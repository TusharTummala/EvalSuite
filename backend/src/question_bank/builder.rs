//! Pure validation / construction logic for questions (unit-tested, no database access).

use crate::database::models::{Difficulty, QuestionKind, QuestionOption};
use crate::errors::{AppError, AppResult};
use serde::Deserialize;

pub const OPTION_IDS: [&str; 6] = ["a", "b", "c", "d", "e", "f"];

#[derive(Deserialize, Clone, Debug)]
pub struct QuestionInput {
    pub kind: QuestionKind,
    pub text: String,
    /// MCQ: option texts (2-6). Ignored for true/false.
    #[serde(default)]
    pub options: Vec<String>,
    /// MCQ: zero-based index of the correct option.
    pub correct_index: Option<usize>,
    /// True/False: the correct answer.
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

/// Validate the question and produce its stored options plus the id of the correct option.
pub fn build_options(input: &QuestionInput) -> AppResult<(Vec<QuestionOption>, String)> {
    let text_len = input.text.trim().chars().count();
    if !(3..=2000).contains(&text_len) {
        return Err(AppError::bad("question text must be between 3 and 2000 characters"));
    }
    if input.explanation.chars().count() > 2000 {
        return Err(AppError::bad("explanation must be at most 2000 characters"));
    }
    if !input.marks.is_finite() || input.marks <= 0.0 || input.marks > 100.0 {
        return Err(AppError::bad("marks must be greater than 0 and at most 100"));
    }
    if !input.negative_marks.is_finite() || input.negative_marks < 0.0 || input.negative_marks > input.marks {
        return Err(AppError::bad("negative marks must be between 0 and the question's marks"));
    }

    match input.kind {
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
        QuestionKind::Mcq => {
            let texts: Vec<String> = input.options.iter().map(|o| o.trim().to_string()).collect();
            if !(2..=6).contains(&texts.len()) {
                return Err(AppError::bad("a multiple-choice question needs between 2 and 6 options"));
            }
            if texts.iter().any(|t| t.is_empty() || t.chars().count() > 500) {
                return Err(AppError::bad("every option must be between 1 and 500 characters"));
            }
            let mut lowered: Vec<String> = texts.iter().map(|t| t.to_lowercase()).collect();
            lowered.sort();
            lowered.dedup();
            if lowered.len() != texts.len() {
                return Err(AppError::bad("options must be distinct"));
            }
            let idx = input
                .correct_index
                .filter(|i| *i < texts.len())
                .ok_or_else(|| AppError::bad("select the correct option"))?;
            let options: Vec<QuestionOption> = texts
                .into_iter()
                .enumerate()
                .map(|(i, text)| QuestionOption { id: OPTION_IDS[i].to_string(), text })
                .collect();
            let correct = options[idx].id.clone();
            Ok((options, correct))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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

    #[test]
    fn builds_mcq() {
        let (opts, correct) = build_options(&mcq()).unwrap();
        assert_eq!(opts.len(), 3);
        assert_eq!(correct, "b");
    }

    #[test]
    fn builds_true_false() {
        let mut q = mcq();
        q.kind = QuestionKind::TrueFalse;
        q.correct_answer = Some(false);
        let (opts, correct) = build_options(&q).unwrap();
        assert_eq!(opts.iter().map(|o| o.id.as_str()).collect::<Vec<_>>(), vec!["true", "false"]);
        assert_eq!(correct, "false");
    }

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
