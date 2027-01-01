
/*
============================================================================
Question Validation and Construction
============================================================================

Provides database-independent validation and construction logic for
question options and their correct-answer identifiers.

Responsibilities:
  - Define the supported option identifiers.
  - Validate question text, explanations, marks, and negative marks.
  - Validate MCQ option counts, content, and uniqueness.
  - Construct standardized True/False options.
  - Resolve the correct answer into its stored option identifier.
  - Verify validation and construction behavior through unit tests.

============================================================================
*/

use crate::database::models::{Difficulty, QuestionKind, QuestionOption};
use crate::errors::{AppError, AppResult};
use serde::Deserialize;

/* Supported option identifiers for multiple-choice questions.
   Identifiers are assigned sequentially according to option position. */
pub const OPTION_IDS: [&str; 6] = ["a", "b", "c", "d", "e", "f"];

/* Deserialized input used to create or update a question.
   Contains question content, answer information, classification,
   and scoring configuration. */
#[derive(Deserialize, Clone, Debug)]
pub struct QuestionInput {
    pub kind: QuestionKind,
    pub text: String,
    /* MCQ option texts. Requires 2-6 options; ignored for True/False questions. */
    #[serde(default)]
    pub options: Vec<String>,
    /* Zero-based index identifying the correct MCQ option. */
    pub correct_index: Option<usize>,
    /* Correct answer for a True/False question. */
    pub correct_answer: Option<bool>,
    #[serde(default)]
    pub explanation: String,
    pub subject_id: String,
    pub category_id: Option<String>,
    pub difficulty: Difficulty,
    pub marks: f64,
    #[serde(default)]
    pub negative_marks: f64,
}

/* Validates question content and scoring configuration, then constructs
   the stored options and returns the identifier of the correct option.
   MCQ options receive alphabetic identifiers; True/False questions use
   the identifiers "true" and "false". */
pub fn build_options(input: &QuestionInput) -> AppResult<(Vec<QuestionOption>, String)> {
    /* Validate the trimmed question text length. */
    let text_len = input.text.trim().chars().count();
    if !(3..=2000).contains(&text_len) {
        return Err(AppError::bad("question text must be between 3 and 2000 characters"));
    }

    /* Enforce the maximum explanation length. */
    if input.explanation.chars().count() > 2000 {
        return Err(AppError::bad("explanation must be at most 2000 characters"));
    }

    /* Require finite, positive marks within the supported maximum. */
    if !input.marks.is_finite() || input.marks <= 0.0 || input.marks > 100.0 {
        return Err(AppError::bad("marks must be greater than 0 and at most 100"));
    }

    /* Negative marks must be finite, non-negative, and no greater than
       the positive marks assigned to the question. */
    if !input.negative_marks.is_finite() || input.negative_marks < 0.0 || input.negative_marks > input.marks {
        return Err(AppError::bad("negative marks must be between 0 and the question's marks"));
    }

    match input.kind {
        /* Construct the fixed True/False option pair and resolve the
           correct-answer identifier from the supplied boolean value. */
        QuestionKind::TrueFalse => {
            let answer = input
                .correct_answer
                .ok_or_else(|| AppError::bad("select whether the statement is true or false"))?;

            let options = vec![
                QuestionOption { id: "true".into(), text: "True".into() },
                QuestionOption { id: "false".into(), text: "False".into() },
            ];

            Ok((options, if answer { "true" } else { "false" }.to_string()))
        }

        /* Validate MCQ options, assign identifiers, and resolve the
           correct option using its zero-based input index. */
        QuestionKind::Mcq => {
            /* Trim whitespace from every option before validation and storage. */
            let texts: Vec<String> = input.options.iter().map(|o| o.trim().to_string()).collect();

            /* Require between two and six options. */
            if !(2..=6).contains(&texts.len()) {
                return Err(AppError::bad("a multiple-choice question needs between 2 and 6 options"));
            }

            /* Reject empty options and options exceeding the character limit. */
            if texts.iter().any(|t| t.is_empty() || t.chars().count() > 500) {
                return Err(AppError::bad("every option must be between 1 and 500 characters"));
            }

            /* Normalize option text to lowercase for case-insensitive
               duplicate detection. */
            let mut lowered: Vec<String> = texts.iter().map(|t| t.to_lowercase()).collect();
            lowered.sort();
            lowered.dedup();

            if lowered.len() != texts.len() {
                return Err(AppError::bad("options must be distinct"));
            }

            /* Ensure the supplied correct-option index refers to an
               existing option. */
            let idx = input
                .correct_index
                .filter(|i| *i < texts.len())
                .ok_or_else(|| AppError::bad("select the correct option"))?;

            /* Assign alphabetic identifiers according to each option's
               original position while preserving the trimmed text. */
            let options: Vec<QuestionOption> = texts
                .into_iter()
                .enumerate()
                .map(|(i, text)| QuestionOption { id: OPTION_IDS[i].to_string(), text })
                .collect();

            /* Resolve the correct option's stored identifier. */
            let correct = options[idx].id.clone();

            Ok((options, correct))
        }
    }
}

/* Unit tests for MCQ and True/False construction and input validation. */
#[cfg(test)]
mod tests {
    use super::*;

    /* Creates a representative MCQ input with three options and
       the second option marked as correct. */
    fn mcq() -> QuestionInput {
        QuestionInput {
            kind: QuestionKind::Mcq,
            text: "What is 2 + 2?".into(),
            options: vec!["3".into(), "4".into(), "5".into()],
            correct_index: Some(1),
            correct_answer: None,
            explanation: String::new(),
            subject_id: "s".into(),
            category_id: None,
            difficulty: Difficulty::Easy,
            marks: 2.0,
            negative_marks: 0.5,
        }
    }

    /* Verifies that MCQ construction creates the expected number of
       options and maps the correct index to its alphabetic identifier. */
    #[test]
    fn builds_mcq() {
        let (opts, correct) = build_options(&mcq()).unwrap();
        assert_eq!(opts.len(), 3);
        assert_eq!(correct, "b");
    }

    /* Verifies that True/False construction creates the fixed option pair
       and maps a false answer to the "false" identifier. */
    #[test]
    fn builds_true_false() {
        let mut q = mcq();
        q.kind = QuestionKind::TrueFalse;
        q.correct_answer = Some(false);

        let (opts, correct) = build_options(&q).unwrap();

        assert_eq!(opts.iter().map(|o| o.id.as_str()).collect::<Vec<_>>(), vec!["true", "false"]);
        assert_eq!(correct, "false");
    }

    /* Verifies rejection of invalid MCQ option counts, duplicate options,
       out-of-range correct indices, excessive negative marks, and zero marks. */
    #[test]
    fn rejects_invalid_input() {
        let mut q = mcq();
        q.options = vec!["x".into()];
        assert!(build_options(&q).is_err());

        let mut q = mcq();
        q.options = vec!["same".into(), "SAME".into()];
        assert!(build_options(&q).is_err());

        let mut q = mcq();
        q.correct_index = Some(9);
        assert!(build_options(&q).is_err());

        let mut q = mcq();
        q.negative_marks = 5.0;
        assert!(build_options(&q).is_err());

        let mut q = mcq();
        q.marks = 0.0;
        assert!(build_options(&q).is_err());
    }
}
