
/*
============================================================================
Examination Scoring
============================================================================

Purpose:
  Implements the examination scoring engine for FR-44 through FR-46.

Responsibilities:
  - Evaluate individual answers against the published question snapshot.
  - Apply positive and negative marking.
  - Calculate total scores, percentages, and pass status.
  - Generate subject-wise performance statistics.
  - Provide deterministic, database-independent scoring functions.

Design:
  All scoring operations are pure functions. They do not access the
  database, making the scoring engine straightforward to test and benchmark.

============================================================================
*/

use crate::api::common::round2;
use crate::database::models::{AnswerState, SnapshotQuestion, SubjectStat};
use std::collections::HashMap;

/*
============================================================================
Answer Outcomes
============================================================================
*/

// Represents the evaluation result of an individual question.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Correct,
    Incorrect,
    Unanswered,
}

impl Outcome {
    // Returns the stable string representation of an answer outcome.
    pub fn as_str(&self) -> &'static str {
        match self {
            Outcome::Correct => "correct",
            Outcome::Incorrect => "incorrect",
            Outcome::Unanswered => "unanswered",
        }
    }
}

/*
============================================================================
Scoring Result
============================================================================
*/

// Contains the overall examination score and subject-wise performance data.
#[derive(Clone, Debug)]
pub struct ScoreResult {
    pub score: f64,
    pub total_marks: f64,
    pub correct: i64,
    pub incorrect: i64,
    pub unanswered: i64,
    pub percentage: f64,
    pub passed: bool,
    pub subject_stats: Vec<SubjectStat>,
}

/*
============================================================================
Individual Answer Evaluation
============================================================================
*/

// Evaluates one answer against the question snapshot.
// Returns the outcome and marks awarded, applying negative marking for incorrect answers.
pub fn evaluate(question: &SnapshotQuestion, answer: Option<&AnswerState>) -> (Outcome, f64) {
    match answer.and_then(|a| a.selected_option_id.as_deref()) {
        None => (Outcome::Unanswered, 0.0),
        Some(selected) if selected == question.correct_option_id => (Outcome::Correct, question.marks),
        Some(_) => (Outcome::Incorrect, -question.negative_marks),
    }
}

/*
============================================================================
Complete Attempt Scoring
============================================================================
*/

// Evaluates all questions in an attempt and calculates the final scoring result.
// Answers missing from the supplied map are treated as unanswered.
pub fn score_attempt(
    questions: &[SnapshotQuestion],
    answers: &HashMap<String, AnswerState>,
    pass_percentage: f64,
) -> ScoreResult {
    let mut score = 0.0;
    let mut total = 0.0;
    let (mut correct, mut incorrect, mut unanswered) = (0i64, 0i64, 0i64);
    let mut stats: Vec<SubjectStat> = Vec::new();
    let mut index: HashMap<&str, usize> = HashMap::new();

    // Evaluate each question and accumulate overall and subject-level results.
    for q in questions {
        let (outcome, awarded) = evaluate(q, answers.get(&q.question_id));
        score += awarded;
        total += q.marks;
        let i = *index.entry(q.subject_id.as_str()).or_insert_with(|| {
            stats.push(SubjectStat {
                subject_id: q.subject_id.clone(),
                subject_name: q.subject_name.clone(),
                correct: 0,
                incorrect: 0,
                unanswered: 0,
                marks_obtained: 0.0,
                marks_total: 0.0,
            });
            stats.len() - 1
        });
        let stat = &mut stats[i];
        stat.marks_total += q.marks;
        stat.marks_obtained += awarded;
        match outcome {
            Outcome::Correct => {
                correct += 1;
                stat.correct += 1;
            }
            Outcome::Incorrect => {
                incorrect += 1;
                stat.incorrect += 1;
            }
            Outcome::Unanswered => {
                unanswered += 1;
                stat.unanswered += 1;
            }
        }
    }

    // Round subject-level marks and aggregate marks to two decimal places.
    for s in &mut stats {
        s.marks_obtained = round2(s.marks_obtained);
        s.marks_total = round2(s.marks_total);
    }
    let score = round2(score);
    let total = round2(total);

    // Prevent negative scores from producing a negative percentage.
    // An examination with zero total marks receives a percentage of zero.
    let percentage = if total > 0.0 { round2((score.max(0.0) / total) * 100.0) } else { 0.0 };

    ScoreResult {
        score,
        total_marks: total,
        correct,
        incorrect,
        unanswered,
        percentage,
        passed: percentage >= pass_percentage,
        subject_stats: stats,
    }
}

/*
============================================================================
Scoring Tests
============================================================================
*/

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::models::{Difficulty, QuestionKind, QuestionOption};

    // Creates a representative MCQ snapshot question for scoring tests.
    fn q(id: &str, subject: &str, marks: f64, neg: f64) -> SnapshotQuestion {
        SnapshotQuestion {
            question_id: id.into(),
            kind: QuestionKind::Mcq,
            text: "t".into(),
            options: vec![
                QuestionOption { id: "a".into(), text: "A".into() },
                QuestionOption { id: "b".into(), text: "B".into() },
            ],
            correct_option_id: "a".into(),
            explanation: String::new(),
            subject_id: subject.into(),
            subject_name: subject.to_uppercase(),
            difficulty: Difficulty::Easy,
            marks,
            negative_marks: neg,
        }
    }

    // Creates an answer state with the specified selected option.
    fn ans(option: Option<&str>) -> AnswerState {
        AnswerState { selected_option_id: option.map(String::from), marked_for_review: false, updated_at: 0 }
    }

    // Verifies correct, incorrect, and unanswered evaluation with negative marking
    // and checks the resulting overall and subject-level statistics.
    #[test]
    fn scores_correct_incorrect_unanswered_with_negative_marking() {
        let qs = vec![q("1", "math", 4.0, 1.0), q("2", "math", 4.0, 1.0), q("3", "phy", 2.0, 0.5), q("4", "phy", 2.0, 0.5)];
        let mut answers = HashMap::new();
        answers.insert("1".to_string(), ans(Some("a"))); // correct  +4
        answers.insert("2".to_string(), ans(Some("b"))); // wrong    -1
        answers.insert("3".to_string(), ans(None)); //      cleared  0
        // 4 not answered                                           0
        let r = score_attempt(&qs, &answers, 40.0);
        assert_eq!(r.score, 3.0);
        assert_eq!(r.total_marks, 12.0);
        assert_eq!((r.correct, r.incorrect, r.unanswered), (1, 1, 2));
        assert_eq!(r.percentage, 25.0);
        assert!(!r.passed);
        assert_eq!(r.subject_stats.len(), 2);
        assert_eq!(r.subject_stats[0].subject_id, "math");
        assert_eq!(r.subject_stats[0].marks_obtained, 3.0);
        assert_eq!(r.subject_stats[1].unanswered, 2);
    }

    // Verifies that negative marking can reduce the raw score below zero
    // without allowing the calculated percentage to become negative.
    #[test]
    fn percentage_never_goes_below_zero() {
        let qs = vec![q("1", "m", 1.0, 1.0)];
        let mut answers = HashMap::new();
        answers.insert("1".to_string(), ans(Some("b")));
        let r = score_attempt(&qs, &answers, 0.0);
        assert_eq!(r.score, -1.0);
        assert_eq!(r.percentage, 0.0);
    }

    // Verifies that achieving exactly the configured pass percentage is sufficient to pass.
    #[test]
    fn pass_mark_is_inclusive() {
        let qs = vec![q("1", "m", 1.0, 0.0), q("2", "m", 1.0, 0.0)];
        let mut answers = HashMap::new();
        answers.insert("1".to_string(), ans(Some("a")));
        assert!(score_attempt(&qs, &answers, 50.0).passed);
        assert!(!score_attempt(&qs, &answers, 50.1).passed);
    }

    // Verifies that an examination with no questions produces a zero score
    // and a zero percentage without division by zero.
    #[test]
    fn empty_paper_scores_zero() {
        let r = score_attempt(&[], &HashMap::new(), 40.0);
        assert_eq!(r.percentage, 0.0);
        assert_eq!(r.total_marks, 0.0);
    }
}
