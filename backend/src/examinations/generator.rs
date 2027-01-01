//! Question paper generation (FR-19 .. FR-25). Pure logic over an in-memory pool.

use crate::database::models::{Difficulty, Exam, Question, SnapshotQuestion};
use crate::errors::{AppError, AppResult};
use rand::seq::SliceRandom;
use rand::Rng;
use serde::Deserialize;
use std::collections::HashMap;

#[derive(Deserialize, Clone, Debug)]
pub struct GenerationConfig {
    pub subject_id: Option<String>,
    #[serde(default)]
    pub category_ids: Vec<String>,
    pub total_questions: usize,
    /// Difficulty distribution in percent. Must add up to 100.
    pub easy_pct: f64,
    pub medium_pct: f64,
    pub hard_pct: f64,
    /// Optional: give every selected question the same marks.
    pub marks_per_question: Option<f64>,
}

/// Split `total` across three buckets according to percentages (largest-remainder method).
pub fn distribute(total: usize, pcts: [f64; 3]) -> [usize; 3] {
    let sum: f64 = pcts.iter().sum();
    let exact: Vec<f64> = pcts.iter().map(|p| total as f64 * p / sum).collect();
    let mut counts = [exact[0].floor() as usize, exact[1].floor() as usize, exact[2].floor() as usize];
    let mut remaining = total - counts.iter().sum::<usize>();
    let mut order = [0usize, 1, 2];
    order.sort_by(|&a, &b| {
        let ra = exact[a] - exact[a].floor();
        let rb = exact[b] - exact[b].floor();
        rb.partial_cmp(&ra).unwrap_or(std::cmp::Ordering::Equal)
    });
    for &i in order.iter().cycle() {
        if remaining == 0 {
            break;
        }
        counts[i] += 1;
        remaining -= 1;
    }
    counts
}

pub fn validate_config(cfg: &GenerationConfig) -> AppResult<()> {
    if cfg.total_questions == 0 || cfg.total_questions > 500 {
        return Err(AppError::bad("total questions must be between 1 and 500"));
    }
    let pcts = [cfg.easy_pct, cfg.medium_pct, cfg.hard_pct];
    if pcts.iter().any(|p| !p.is_finite() || *p < 0.0) {
        return Err(AppError::bad("difficulty percentages must be zero or more"));
    }
    if (pcts.iter().sum::<f64>() - 100.0).abs() > 0.01 {
        return Err(AppError::bad("difficulty percentages must add up to 100"));
    }
    if let Some(m) = cfg.marks_per_question {
        if !m.is_finite() || m <= 0.0 || m > 100.0 {
            return Err(AppError::bad("marks per question must be greater than 0 and at most 100"));
        }
    }
    Ok(())
}

/// Randomly pick questions from `pool` honouring the requested difficulty distribution.
/// The result is ordered easy -> medium -> hard.
pub fn select_questions<R: Rng + ?Sized>(
    pool: Vec<Question>,
    cfg: &GenerationConfig,
    rng: &mut R,
) -> AppResult<Vec<Question>> {
    validate_config(cfg)?;
    let counts = distribute(cfg.total_questions, [cfg.easy_pct, cfg.medium_pct, cfg.hard_pct]);
    let levels = [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard];
    let mut buckets: HashMap<Difficulty, Vec<Question>> = HashMap::new();
    for q in pool {
        buckets.entry(q.difficulty).or_default().push(q);
    }
    let mut selected = Vec::with_capacity(cfg.total_questions);
    for (level, need) in levels.iter().zip(counts) {
        if need == 0 {
            continue;
        }
        let mut bucket = buckets.remove(level).unwrap_or_default();
        if bucket.len() < need {
            return Err(AppError::BadRequest(format!(
                "not enough {} questions: need {need}, only {} available",
                level.as_str(),
                bucket.len()
            )));
        }
        bucket.shuffle(rng);
        bucket.truncate(need);
        selected.extend(bucket);
    }
    Ok(selected)
}

/// Build the immutable paper that is stored when an examination is published.
pub fn build_snapshot(
    questions: &[Question],
    subject_names: &HashMap<String, String>,
    marks_per_question: Option<f64>,
) -> Vec<SnapshotQuestion> {
    questions
        .iter()
        .map(|q| {
            let marks = marks_per_question.unwrap_or(q.marks);
            SnapshotQuestion {
                question_id: q.id.clone(),
                kind: q.kind,
                text: q.text.clone(),
                options: q.options.clone(),
                correct_option_id: q.correct_option_id.clone(),
                explanation: q.explanation.clone(),
                subject_id: q.subject_id.clone(),
                subject_name: subject_names.get(&q.subject_id).cloned().unwrap_or_default(),
                difficulty: q.difficulty,
                marks,
                // Keep the penalty proportional when marks are overridden.
                negative_marks: if marks_per_question.is_some() && q.marks > 0.0 {
                    ((q.negative_marks / q.marks) * marks * 100.0).round() / 100.0
                } else {
                    q.negative_marks
                },
            }
        })
        .collect()
}

pub fn total_marks(snapshot: &[SnapshotQuestion]) -> f64 {
    ((snapshot.iter().map(|q| q.marks).sum::<f64>()) * 100.0).round() / 100.0
}

/// Convenience for tests and callers that only have an `Exam`.
pub fn exam_question_count(exam: &Exam) -> usize {
    if exam.snapshot.is_empty() {
        exam.draft_question_ids.len()
    } else {
        exam.snapshot.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::models::{QuestionKind, QuestionOption};
    use rand::rngs::StdRng;
    use rand::SeedableRng;

    fn question(id: usize, d: Difficulty) -> Question {
        Question {
            id: format!("q{id}"),
            kind: QuestionKind::Mcq,
            text: "t".into(),
            options: vec![
                QuestionOption { id: "a".into(), text: "A".into() },
                QuestionOption { id: "b".into(), text: "B".into() },
            ],
            correct_option_id: "a".into(),
            explanation: String::new(),
            subject_id: "s".into(),
            category_id: None,
            difficulty: d,
            marks: 2.0,
            negative_marks: 0.5,
            archived: false,
            usage_count: 0,
            created_by: "u".into(),
            created_at: 0,
            updated_at: 0,
        }
    }

    fn pool() -> Vec<Question> {
        let mut v = vec![];
        for i in 0..10 {
            v.push(question(i, Difficulty::Easy));
            v.push(question(100 + i, Difficulty::Medium));
            v.push(question(200 + i, Difficulty::Hard));
        }
        v
    }

    fn cfg(total: usize, e: f64, m: f64, h: f64) -> GenerationConfig {
        GenerationConfig {
            subject_id: None,
            category_ids: vec![],
            total_questions: total,
            easy_pct: e,
            medium_pct: m,
            hard_pct: h,
            marks_per_question: None,
        }
    }

    #[test]
    fn distribution_adds_up() {
        assert_eq!(distribute(10, [50.0, 30.0, 20.0]), [5, 3, 2]);
        let d = distribute(10, [33.4, 33.3, 33.3]);
        assert_eq!(d.iter().sum::<usize>(), 10);
        assert_eq!(distribute(7, [0.0, 100.0, 0.0]), [0, 7, 0]);
    }

    #[test]
    fn selects_requested_mix() {
        let mut rng = StdRng::seed_from_u64(7);
        let picked = select_questions(pool(), &cfg(10, 50.0, 30.0, 20.0), &mut rng).unwrap();
        assert_eq!(picked.len(), 10);
        let count = |d| picked.iter().filter(|q| q.difficulty == d).count();
        assert_eq!((count(Difficulty::Easy), count(Difficulty::Medium), count(Difficulty::Hard)), (5, 3, 2));
        let mut ids: Vec<_> = picked.iter().map(|q| q.id.clone()).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), 10, "no duplicates");
    }

    #[test]
    fn reports_shortage() {
        let mut rng = StdRng::seed_from_u64(1);
        let err = select_questions(pool(), &cfg(20, 100.0, 0.0, 0.0), &mut rng).unwrap_err();
        assert!(err.to_string().contains("not enough easy"));
    }

    #[test]
    fn rejects_bad_percentages() {
        let mut rng = StdRng::seed_from_u64(1);
        assert!(select_questions(pool(), &cfg(5, 50.0, 30.0, 30.0), &mut rng).is_err());
        assert!(select_questions(pool(), &cfg(0, 50.0, 25.0, 25.0), &mut rng).is_err());
    }

    #[test]
    fn snapshot_applies_marks_override_proportionally() {
        let qs = vec![question(1, Difficulty::Easy)];
        let names: HashMap<String, String> = [("s".to_string(), "Maths".to_string())].into();
        let snap = build_snapshot(&qs, &names, Some(4.0));
        assert_eq!(snap[0].marks, 4.0);
        assert_eq!(snap[0].negative_marks, 1.0);
        assert_eq!(snap[0].subject_name, "Maths");
        assert_eq!(total_marks(&snap), 4.0);
        let plain = build_snapshot(&qs, &names, None);
        assert_eq!((plain[0].marks, plain[0].negative_marks), (2.0, 0.5));
    }
}
