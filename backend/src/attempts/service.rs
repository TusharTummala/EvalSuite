//! Attempt lifecycle: start / resume, submit exactly once, auto-submit, scoring.

use super::repository as repo;
use crate::database::{
    models::{Attempt, AttemptStatus, Exam, ExamStatus, QuestionKind},
    new_id, now_ms, Db,
};
use crate::errors::{AppError, AppResult};
use crate::examinations::{repository as exam_repo, rules};
use crate::scoring::score_attempt;
use rand::seq::SliceRandom;
use rand::Rng;
use std::collections::HashMap;

/// Clock-skew / network grace for requests that arrive right at the deadline.
pub const GRACE_MS: i64 = 5_000;

/// Create the attempt document: shuffled question order and option orders (FR-23, FR-24).
pub fn build_attempt<R: Rng + ?Sized>(exam: &Exam, student_id: &str, attempt_no: i64, now: i64, rng: &mut R) -> Attempt {
    let mut order: Vec<String> = exam.snapshot.iter().map(|q| q.question_id.clone()).collect();
    if exam.shuffle_questions {
        order.shuffle(rng);
    }
    let mut option_orders: HashMap<String, Vec<String>> = HashMap::new();
    for q in &exam.snapshot {
        let mut ids: Vec<String> = q.options.iter().map(|o| o.id.clone()).collect();
        // True/False keeps its natural order.
        if exam.shuffle_options && q.kind == QuestionKind::Mcq {
            ids.shuffle(rng);
        }
        option_orders.insert(q.question_id.clone(), ids);
    }
    Attempt {
        id: new_id(),
        exam_id: exam.id.clone(),
        student_id: student_id.to_string(),
        attempt_no,
        status: AttemptStatus::InProgress,
        started_at: now,
        deadline_at: (now + exam.duration_minutes * 60_000).min(exam.end_at),
        question_order: order,
        option_orders,
        answers: HashMap::new(),
        submitted_at: None,
        submit_reason: None,
        scored: false,
        score: 0.0,
        total_marks: exam.total_marks,
        correct: 0,
        incorrect: 0,
        unanswered: 0,
        percentage: 0.0,
        passed: false,
        subject_stats: vec![],
        time_taken_secs: 0,
    }
}

/// Start a new attempt, or resume the active one (FR-35, FR-43). Returns `(attempt, resumed)`.
pub async fn start(db: &Db, exam: &Exam, student_id: &str) -> AppResult<(Attempt, bool)> {
    if exam.status != ExamStatus::Published {
        return Err(AppError::conflict("this examination is not available"));
    }
    if !rules::is_eligible(exam, student_id) {
        return Err(AppError::Forbidden);
    }
    let now = now_ms();

    if let Some(active) = repo::find_active(db, &exam.id, student_id).await? {
        if now < active.deadline_at + GRACE_MS && now <= active.deadline_at {
            return Ok((active, true));
        }
        // The previous attempt ran out of time while the student was away: close it first.
        finalize(db, &active.id).await?;
    }

    if now < exam.start_at {
        return Err(AppError::conflict("this examination has not started yet"));
    }
    if now > exam.end_at {
        return Err(AppError::conflict("this examination has ended"));
    }
    let used = repo::count_for(db, &exam.id, student_id).await? as i64;
    if used >= exam.max_attempts {
        return Err(AppError::conflict("you have used all your attempts"));
    }

    let attempt = {
        let mut rng = <rand::rngs::StdRng as rand::SeedableRng>::from_entropy();
        build_attempt(exam, student_id, used + 1, now, &mut rng)
    };
    match repo::insert(db, &attempt).await {
        Ok(()) => Ok((attempt, false)),
        // A concurrent request won the race (unique index): hand back the winner's attempt.
        Err(AppError::Conflict(_)) => match repo::find_active(db, &exam.id, student_id).await? {
            Some(active) => Ok((active, true)),
            None => Err(AppError::conflict("could not start the attempt, please try again")),
        },
        Err(e) => Err(e),
    }
}

/// Submit an attempt (idempotent). Whichever caller wins the atomic transition scores it; every
/// other caller (second click, auto-submit sweeper, ...) just receives the stored result.
pub async fn finalize(db: &Db, attempt_id: &str) -> AppResult<Attempt> {
    let attempt = repo::find_by_id(db, attempt_id).await?.ok_or_else(|| AppError::not_found("attempt"))?;
    if attempt.status == AttemptStatus::InProgress {
        let now = now_ms();
        let (submitted_at, reason) = if now >= attempt.deadline_at {
            (attempt.deadline_at, "timeout")
        } else {
            (now, "manual")
        };
        let taken = ((submitted_at - attempt.started_at) / 1000).max(0);
        if let Some(won) = repo::begin_submit(db, attempt_id, submitted_at, reason, taken).await? {
            return score_and_store(db, won).await;
        }
    }
    let current = repo::find_by_id(db, attempt_id).await?.ok_or_else(|| AppError::not_found("attempt"))?;
    if current.scored {
        Ok(current)
    } else {
        score_and_store(db, current).await
    }
}

async fn score_and_store(db: &Db, attempt: Attempt) -> AppResult<Attempt> {
    let exam = exam_repo::find_by_id(db, &attempt.exam_id)
        .await?
        .ok_or_else(|| AppError::Internal(format!("exam {} missing for attempt {}", attempt.exam_id, attempt.id)))?;
    let result = score_attempt(&exam.snapshot, &attempt.answers, exam.pass_percentage);
    repo::store_score(db, &attempt.id, &result).await?;
    repo::find_by_id(db, &attempt.id).await?.ok_or_else(|| AppError::not_found("attempt"))
}

/// Background job (FR-42): auto-submit expired attempts and finish any scoring that was
/// interrupted (e.g. by a server restart between submit and score).
pub async fn sweep(db: &Db) {
    match repo::find_expired(db, now_ms(), 200).await {
        Ok(list) => {
            for a in list {
                if let Err(e) = finalize(db, &a.id).await {
                    tracing::warn!("auto-submit of attempt {} failed: {e}", a.id);
                }
            }
        }
        Err(e) => tracing::warn!("sweeper: could not load expired attempts: {e}"),
    }
    match repo::find_unscored(db, 200).await {
        Ok(list) => {
            for a in list {
                if let Err(e) = score_and_store(db, a.clone()).await {
                    tracing::warn!("scoring attempt {} failed: {e}", a.id);
                }
            }
        }
        Err(e) => tracing::warn!("sweeper: could not load unscored attempts: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::models::*;
    use rand::rngs::StdRng;
    use rand::SeedableRng;

    fn exam(shuffle_q: bool, shuffle_o: bool) -> Exam {
        let snapshot: Vec<SnapshotQuestion> = (0..20)
            .map(|i| SnapshotQuestion {
                question_id: format!("q{i}"),
                kind: if i == 0 { QuestionKind::TrueFalse } else { QuestionKind::Mcq },
                text: "t".into(),
                options: if i == 0 {
                    vec![
                        QuestionOption { id: "true".into(), text: "True".into() },
                        QuestionOption { id: "false".into(), text: "False".into() },
                    ]
                } else {
                    ["a", "b", "c", "d"].iter().map(|o| QuestionOption { id: o.to_string(), text: o.to_string() }).collect()
                },
                correct_option_id: "a".into(),
                explanation: String::new(),
                subject_id: "s".into(),
                subject_name: "S".into(),
                difficulty: Difficulty::Easy,
                marks: 1.0,
                negative_marks: 0.0,
            })
            .collect();
        Exam {
            id: "e".into(),
            title: "t".into(),
            description: String::new(),
            instructions: String::new(),
            status: ExamStatus::Published,
            start_at: 0,
            end_at: 10_000_000,
            duration_minutes: 30,
            max_attempts: 1,
            pass_percentage: 40.0,
            eligibility: Eligibility { mode: EligibilityMode::All, student_ids: vec![] },
            result_visibility: ResultVisibility::Immediate,
            results_released: false,
            shuffle_questions: shuffle_q,
            shuffle_options: shuffle_o,
            marks_per_question: None,
            draft_question_ids: vec![],
            snapshot,
            total_marks: 20.0,
            published_at: Some(0),
            created_by: "a".into(),
            created_at: 0,
            updated_at: 0,
        }
    }

    #[test]
    fn attempt_contains_every_question_exactly_once() {
        let e = exam(true, true);
        let a = build_attempt(&e, "s1", 1, 1_000, &mut StdRng::seed_from_u64(3));
        let mut ids = a.question_order.clone();
        ids.sort();
        let mut expected: Vec<String> = e.snapshot.iter().map(|q| q.question_id.clone()).collect();
        expected.sort();
        assert_eq!(ids, expected);
        for (qid, order) in &a.option_orders {
            let mut o = order.clone();
            o.sort();
            let q = e.snapshot.iter().find(|q| &q.question_id == qid).unwrap();
            let mut want: Vec<String> = q.options.iter().map(|o| o.id.clone()).collect();
            want.sort();
            assert_eq!(o, want);
        }
    }

    #[test]
    fn true_false_options_never_shuffle() {
        let e = exam(true, true);
        for seed in 0..20 {
            let a = build_attempt(&e, "s1", 1, 0, &mut StdRng::seed_from_u64(seed));
            assert_eq!(a.option_orders["q0"], vec!["true".to_string(), "false".to_string()]);
        }
    }

    #[test]
    fn no_shuffle_keeps_authored_order() {
        let e = exam(false, false);
        let a = build_attempt(&e, "s1", 1, 0, &mut StdRng::seed_from_u64(5));
        assert_eq!(a.question_order[0], "q0");
        assert_eq!(a.question_order[19], "q19");
        assert_eq!(a.option_orders["q1"], vec!["a", "b", "c", "d"]);
    }

    #[test]
    fn deadline_is_capped_by_exam_end() {
        let mut e = exam(false, false);
        e.end_at = 1_000 + 5 * 60_000; // window closes 5 minutes after the student starts
        let a = build_attempt(&e, "s1", 1, 1_000, &mut StdRng::seed_from_u64(1));
        assert_eq!(a.deadline_at, e.end_at);
        e.end_at = 100_000_000;
        let a = build_attempt(&e, "s1", 1, 1_000, &mut StdRng::seed_from_u64(1));
        assert_eq!(a.deadline_at, 1_000 + 30 * 60_000);
    }
}
