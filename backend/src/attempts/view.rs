//! Student-facing representations. They never contain the answer key while an attempt is running.

use crate::database::models::*;
use crate::examinations::rules;
use crate::scoring::evaluate;
use serde::Serialize;
use std::collections::HashMap;

#[derive(Serialize, Debug)]
pub struct ViewQuestion {
    pub question_id: String,
    pub kind: QuestionKind,
    pub text: String,
    pub options: Vec<QuestionOption>,
    pub marks: f64,
    pub negative_marks: f64,
    pub subject_name: String,
}

#[derive(Serialize, Debug)]
pub struct AttemptView {
    pub id: String,
    pub exam_id: String,
    pub exam_title: String,
    pub instructions: String,
    pub attempt_no: i64,
    pub started_at: i64,
    pub deadline_at: i64,
    /// Server clock, so the browser can correct for local clock drift.
    pub server_time: i64,
    pub questions: Vec<ViewQuestion>,
    pub answers: HashMap<String, AnswerState>,
}

/// Build the in-progress view: questions in this attempt's order, options in this attempt's order.
pub fn attempt_view(exam: &Exam, attempt: &Attempt, now: i64) -> AttemptView {
    let by_id: HashMap<&str, &SnapshotQuestion> = exam.snapshot.iter().map(|q| (q.question_id.as_str(), q)).collect();
    let questions = attempt
        .question_order
        .iter()
        .filter_map(|qid| by_id.get(qid.as_str()))
        .map(|q| {
            let order = attempt.option_orders.get(&q.question_id);
            let options = match order {
                Some(order) => order
                    .iter()
                    .filter_map(|oid| q.options.iter().find(|o| &o.id == oid).cloned())
                    .collect(),
                None => q.options.clone(),
            };
            ViewQuestion {
                question_id: q.question_id.clone(),
                kind: q.kind,
                text: q.text.clone(),
                options,
                marks: q.marks,
                negative_marks: q.negative_marks,
                subject_name: q.subject_name.clone(),
            }
        })
        .collect();
    AttemptView {
        id: attempt.id.clone(),
        exam_id: exam.id.clone(),
        exam_title: exam.title.clone(),
        instructions: exam.instructions.clone(),
        attempt_no: attempt.attempt_no,
        started_at: attempt.started_at,
        deadline_at: attempt.deadline_at,
        server_time: now,
        questions,
        answers: attempt.answers.clone(),
    }
}

#[derive(Serialize, Debug)]
pub struct ReviewItem {
    pub question_id: String,
    pub text: String,
    pub kind: QuestionKind,
    pub options: Vec<QuestionOption>,
    pub selected_option_id: Option<String>,
    pub correct_option_id: String,
    pub explanation: String,
    pub outcome: &'static str,
    pub marks_awarded: f64,
    pub marks: f64,
    pub subject_name: String,
    pub marked_for_review: bool,
}

#[derive(Serialize, Debug)]
pub struct Summary {
    pub score: f64,
    pub total_marks: f64,
    pub percentage: f64,
    pub passed: bool,
    pub pass_percentage: f64,
    pub correct: i64,
    pub incorrect: i64,
    pub unanswered: i64,
    pub subject_stats: Vec<SubjectStat>,
}

#[derive(Serialize, Debug)]
pub struct ResultView {
    pub attempt_id: String,
    pub exam_id: String,
    pub exam_title: String,
    pub attempt_no: i64,
    pub started_at: i64,
    pub submitted_at: Option<i64>,
    pub submit_reason: Option<String>,
    pub time_taken_secs: i64,
    pub visible: bool,
    pub message: Option<String>,
    pub summary: Option<Summary>,
    pub review: Option<Vec<ReviewItem>>,
}

/// FR-47: individual result. Score and review are only included when the examination's
/// result-visibility rule allows it for this student.
pub fn result_view(exam: &Exam, attempt: &Attempt, now: i64, student_has_submitted: bool) -> ResultView {
    let visible = rules::result_visible(exam, now, student_has_submitted);
    let message = if visible {
        None
    } else {
        Some(match exam.result_visibility {
            ResultVisibility::AfterEnd => "Results will be available after the examination window closes.".to_string(),
            ResultVisibility::Manual => "Results will be available once your instructor releases them.".to_string(),
            ResultVisibility::Immediate => "Your result is being processed.".to_string(),
        })
    };
    let (summary, review) = if visible {
        let by_id: HashMap<&str, &SnapshotQuestion> = exam.snapshot.iter().map(|q| (q.question_id.as_str(), q)).collect();
        let review: Vec<ReviewItem> = attempt
            .question_order
            .iter()
            .filter_map(|qid| by_id.get(qid.as_str()))
            .map(|q| {
                let answer = attempt.answers.get(&q.question_id);
                let (outcome, awarded) = evaluate(q, answer);
                let options = match attempt.option_orders.get(&q.question_id) {
                    Some(order) => order.iter().filter_map(|oid| q.options.iter().find(|o| &o.id == oid).cloned()).collect(),
                    None => q.options.clone(),
                };
                ReviewItem {
                    question_id: q.question_id.clone(),
                    text: q.text.clone(),
                    kind: q.kind,
                    options,
                    selected_option_id: answer.and_then(|a| a.selected_option_id.clone()),
                    correct_option_id: q.correct_option_id.clone(),
                    explanation: q.explanation.clone(),
                    outcome: outcome.as_str(),
                    marks_awarded: awarded,
                    marks: q.marks,
                    subject_name: q.subject_name.clone(),
                    marked_for_review: answer.map(|a| a.marked_for_review).unwrap_or(false),
                }
            })
            .collect();
        (
            Some(Summary {
                score: attempt.score,
                total_marks: attempt.total_marks,
                percentage: attempt.percentage,
                passed: attempt.passed,
                pass_percentage: exam.pass_percentage,
                correct: attempt.correct,
                incorrect: attempt.incorrect,
                unanswered: attempt.unanswered,
                subject_stats: attempt.subject_stats.clone(),
            }),
            Some(review),
        )
    } else {
        (None, None)
    };
    ResultView {
        attempt_id: attempt.id.clone(),
        exam_id: exam.id.clone(),
        exam_title: exam.title.clone(),
        attempt_no: attempt.attempt_no,
        started_at: attempt.started_at,
        submitted_at: attempt.submitted_at,
        submit_reason: attempt.submit_reason.clone(),
        time_taken_secs: attempt.time_taken_secs,
        visible,
        message,
        summary,
        review,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::attempts::service::build_attempt;
    use rand::{rngs::StdRng, SeedableRng};

    fn exam() -> Exam {
        Exam {
            id: "e".into(),
            title: "Secret".into(),
            description: String::new(),
            instructions: String::new(),
            status: ExamStatus::Published,
            start_at: 0,
            end_at: 1_000_000,
            duration_minutes: 10,
            max_attempts: 1,
            pass_percentage: 40.0,
            eligibility: Eligibility { mode: EligibilityMode::All, student_ids: vec![] },
            result_visibility: ResultVisibility::Manual,
            results_released: false,
            shuffle_questions: true,
            shuffle_options: true,
            marks_per_question: None,
            draft_question_ids: vec![],
            snapshot: vec![SnapshotQuestion {
                question_id: "q1".into(),
                kind: QuestionKind::Mcq,
                text: "Pick".into(),
                options: ["a", "b", "c"].iter().map(|o| QuestionOption { id: o.to_string(), text: o.to_string() }).collect(),
                correct_option_id: "b".into(),
                explanation: "because".into(),
                subject_id: "s".into(),
                subject_name: "S".into(),
                difficulty: Difficulty::Easy,
                marks: 1.0,
                negative_marks: 0.0,
            }],
            total_marks: 1.0,
            published_at: Some(0),
            created_by: "a".into(),
            created_at: 0,
            updated_at: 0,
        }
    }

    #[test]
    fn running_attempt_view_never_leaks_the_answer_key() {
        let e = exam();
        let a = build_attempt(&e, "s", 1, 0, &mut StdRng::seed_from_u64(1));
        let json = serde_json::to_string(&attempt_view(&e, &a, 0)).unwrap();
        assert!(!json.contains("correct_option_id"));
        assert!(!json.contains("because"));
    }

    #[test]
    fn hidden_results_expose_nothing() {
        let e = exam();
        let a = build_attempt(&e, "s", 1, 0, &mut StdRng::seed_from_u64(1));
        let hidden = result_view(&e, &a, 10, true);
        assert!(!hidden.visible && hidden.summary.is_none() && hidden.review.is_none());
        let mut released = e.clone();
        released.results_released = true;
        let shown = result_view(&released, &a, 10, true);
        assert!(shown.visible && shown.review.unwrap()[0].correct_option_id == "b");
    }
}
