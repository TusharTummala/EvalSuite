
/*
============================================================================
Question Paper Generation
============================================================================

Implements question paper generation logic using an in-memory question pool
(FR-19 through FR-25).

Responsibilities:
  - Validate question generation configuration.
  - Distribute the requested question count across difficulty levels.
  - Randomly select questions while enforcing availability requirements.
  - Build immutable question snapshots for published examinations.
  - Calculate examination marks and determine question counts.

============================================================================
*/

use crate::database::models::{Difficulty, Exam, Question, SnapshotQuestion};
use crate::errors::{AppError, AppResult};
use rand::seq::SliceRandom;
use rand::Rng;
use serde::Deserialize;
use std::collections::HashMap;

/* Defines the parameters used to generate an examination question paper. */
#[derive(Deserialize, Clone, Debug)]
pub struct GenerationConfig {
    pub subject_id: Option<String>,
    #[serde(default)]
    pub category_ids: Vec<String>,
    pub total_questions: usize,

    /* Difficulty distribution percentages; the values must sum to 100. */
    pub easy_pct: f64,
    pub medium_pct: f64,
    pub hard_pct: f64,

    /* Optional override applied uniformly to every selected question. */
    pub marks_per_question: Option<f64>,
}

/* Splits a total question count across three difficulty buckets using the largest-remainder method. */
pub fn distribute(total: usize, pcts: [f64; 3]) -> [usize; 3] {
    let sum: f64 = pcts.iter().sum();

    /* Calculate the exact fractional allocation for each difficulty level. */
    let exact: Vec<f64> = pcts.iter().map(|p| total as f64 * p / sum).collect();

    /* Assign the integer portions before distributing the remaining questions. */
    let mut counts = [exact[0].floor() as usize, exact[1].floor() as usize, exact[2].floor() as usize];
    let mut remaining = total - counts.iter().sum::<usize>();

    /* Prioritize buckets with the largest fractional remainders. */
    let mut order = [0usize, 1, 2];
    order.sort_by(|&a, &b| {
        let ra = exact[a] - exact[a].floor();
        let rb = exact[b] - exact[b].floor();
        rb.partial_cmp(&ra).unwrap_or(std::cmp::Ordering::Equal)
    });

    /* Allocate remaining questions in remainder order until the total is reached. */
    for &i in order.iter().cycle() {
        if remaining == 0 {
            break;
        }
        counts[i] += 1;
        remaining -= 1;
    }

    counts
}

/* Validates question count, difficulty percentages, and optional marks configuration. */
pub fn validate_config(cfg: &GenerationConfig) -> AppResult<()> {
    if cfg.total_questions == 0 || cfg.total_questions > 500 {
        return Err(AppError::bad("total questions must be between 1 and 500"));
    }

    let pcts = [cfg.easy_pct, cfg.medium_pct, cfg.hard_pct];

    /* Reject negative, non-finite, or otherwise invalid difficulty percentages. */
    if pcts.iter().any(|p| !p.is_finite() || *p < 0.0) {
        return Err(AppError::bad("difficulty percentages must be zero or more"));
    }

    /* Allow a small tolerance when checking the percentage total. */
    if (pcts.iter().sum::<f64>() - 100.0).abs() > 0.01 {
        return Err(AppError::bad("difficulty percentages must add up to 100"));
    }

    /* Validate the optional uniform marks override when provided. */
    if let Some(m) = cfg.marks_per_question {
        if !m.is_finite() || m <= 0.0 || m > 100.0 {
            return Err(AppError::bad("marks per question must be greater than 0 and at most 100"));
        }
    }

    Ok(())
}

/* Randomly selects questions according to the requested difficulty distribution.
   Returns questions ordered by difficulty: easy, medium, then hard. */
pub fn select_questions<R: Rng + ?Sized>(
    pool: Vec<Question>,
    cfg: &GenerationConfig,
    rng: &mut R,
) -> AppResult<Vec<Question>> {
    validate_config(cfg)?;

    /* Determine the required number of questions for each difficulty level. */
    let counts = distribute(cfg.total_questions, [cfg.easy_pct, cfg.medium_pct, cfg.hard_pct]);
    let levels = [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard];

    /* Group the available questions by their difficulty level. */
    let mut buckets: HashMap<Difficulty, Vec<Question>> = HashMap::new();
    for q in pool {
        buckets.entry(q.difficulty).or_default().push(q);
    }

    /* Select the required number of questions from each difficulty bucket. */
    let mut selected = Vec::with_capacity(cfg.total_questions);
    for (level, need) in levels.iter().zip(counts) {
        if need == 0 {
            continue;
        }

        let mut bucket = buckets.remove(level).unwrap_or_default();

        /* Fail generation if the pool cannot satisfy the requested allocation. */
        if bucket.len() < need {
            return Err(AppError::BadRequest(format!(
                "not enough {} questions: need {need}, only {} available",
                level.as_str(),
                bucket.len()
            )));
        }

        /* Randomize the bucket before taking the required number of questions. */
        bucket.shuffle(rng);
        bucket.truncate(need);
        selected.extend(bucket);
    }

    Ok(selected)
}

/* Builds the immutable question snapshot stored when an examination is published. */
pub fn build_snapshot(
    questions: &[Question],
    subject_names: &HashMap<String, String>,
    marks_per_question: Option<f64>,
) -> Vec<SnapshotQuestion> {
    questions
        .iter()
        .map(|q| {
            /* Apply the configured marks override, or retain the question's original marks. */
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

                /* Preserve the original penalty-to-marks ratio when marks are overridden. */
                negative_marks: if marks_per_question.is_some() && q.marks > 0.0 {
                    ((q.negative_marks / q.marks) * marks * 100.0).round() / 100.0
                } else {
                    q.negative_marks
                },
            }
        })
        .collect()
}

/* Calculates the total marks available across all questions in a snapshot. */
pub fn total_marks(snapshot: &[SnapshotQuestion]) -> f64 {
    ((snapshot.iter().map(|q| q.marks).sum::<f64>()) * 100.0).round() / 100.0
}

/* Returns the effective question count for an examination.
   Uses the published snapshot when available, otherwise falls back to draft IDs. */
pub fn exam_question_count(exam: &Exam) -> usize {
    if exam.snapshot.is_empty() {
        exam.draft_question_ids.len()
    } else {
        exam.snapshot.len()
    }
}

/* Unit tests for question distribution, selection, validation, and snapshot generation. */
#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::models::{QuestionKind, QuestionOption};
    use rand::rngs::StdRng;
    use rand::SeedableRng;

    /* Creates a question fixture with the supplied ID and difficulty. */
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

    /* Builds a test pool containing ten questions at each difficulty level. */
    fn pool() -> Vec<Question> {
        let mut v = vec![];
        for i in 0..10 {
            v.push(question(i, Difficulty::Easy));
            v.push(question(100 + i, Difficulty::Medium));
            v.push(question(200 + i, Difficulty::Hard));
        }
        v
    }

    /* Creates a generation configuration with the supplied count and difficulty percentages. */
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

    /* Verifies that difficulty allocations sum to the requested total. */
    #[test]
    fn distribution_adds_up() {
        assert_eq!(distribute(10, [50.0, 30.0, 20.0]), [5, 3, 2]);
        let d = distribute(10, [33.4, 33.3, 33.3]);
        assert_eq!(d.iter().sum::<usize>(), 10);
        assert_eq!(distribute(7, [0.0, 100.0, 0.0]), [0, 7, 0]);
    }

    /* Verifies that selection follows the requested difficulty mix without duplicate questions. */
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

    /* Verifies that selection returns an error when a difficulty bucket has insufficient questions. */
    #[test]
    fn reports_shortage() {
        let mut rng = StdRng::seed_from_u64(1);
        let err = select_questions(pool(), &cfg(20, 100.0, 0.0, 0.0), &mut rng).unwrap_err();
        assert!(err.to_string().contains("not enough easy"));
    }

    /* Verifies that invalid question counts and difficulty percentages are rejected. */
    #[test]
    fn rejects_bad_percentages() {
        let mut rng = StdRng::seed_from_u64(1);
        assert!(select_questions(pool(), &cfg(5, 50.0, 30.0, 30.0), &mut rng).is_err());
        assert!(select_questions(pool(), &cfg(0, 50.0, 25.0, 25.0), &mut rng).is_err());
    }

    /* Verifies that marks overrides preserve the negative-marking ratio and subject metadata. */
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
