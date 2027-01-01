
/*
============================================================================
Examination Business Rules
============================================================================

Defines validation and lifecycle rules for examination management.

Responsibilities:
  - Validate examination input and enforce field constraints.
  - Construct new examination records with consistent defaults.
  - Normalize eligibility settings and remove duplicate student IDs.
  - Enforce status-dependent examination editing restrictions.
  - Determine the current examination lifecycle phase.
  - Control student result visibility.
  - Check student eligibility for examinations.
  - Verify business rules through unit tests.

============================================================================
*/

use crate::database::models::*;
use crate::errors::{AppError, AppResult};
use serde::Deserialize;

/* Input data required to create or update an examination.
   Description and instructions default to empty strings when omitted. */
#[derive(Deserialize, Clone, Debug)]
pub struct ExamInput {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub instructions: String,
    pub start_at: i64,
    pub end_at: i64,
    pub duration_minutes: i64,
    pub max_attempts: i64,
    pub pass_percentage: f64,
    pub eligibility: Eligibility,
    pub result_visibility: ResultVisibility,
    pub shuffle_questions: bool,
    pub shuffle_options: bool,
}

/* Validates examination input against supported field constraints.
   Returns a validation error when any required constraint is violated. */
pub fn validate_input(i: &ExamInput) -> AppResult<()> {
    let title_len = i.title.trim().chars().count();
    if !(3..=120).contains(&title_len) {
        return Err(AppError::bad("title must be between 3 and 120 characters"));
    }

    if i.description.chars().count() > 2000 {
        return Err(AppError::bad("description must be at most 2000 characters"));
    }

    if i.instructions.chars().count() > 5000 {
        return Err(AppError::bad("instructions must be at most 5000 characters"));
    }

    if i.start_at <= 0 || i.end_at <= i.start_at {
        return Err(AppError::bad("the end date must be after the start date"));
    }

    if !(1..=720).contains(&i.duration_minutes) {
        return Err(AppError::bad("duration must be between 1 and 720 minutes"));
    }

    if !(1..=20).contains(&i.max_attempts) {
        return Err(AppError::bad("maximum attempts must be between 1 and 20"));
    }

    if !i.pass_percentage.is_finite() || !(0.0..=100.0).contains(&i.pass_percentage) {
        return Err(AppError::bad("pass percentage must be between 0 and 100"));
    }

    Ok(())
}

/* Constructs a new draft examination from validated input.
   Trims text fields, normalizes eligibility, initializes publication and
   paper-related fields, and records the creator and timestamps. */
pub fn new_exam(input: ExamInput, admin_id: &str, id: String, now: i64) -> Exam {
    Exam {
        id,
        title: input.title.trim().to_string(),
        description: input.description.trim().to_string(),
        instructions: input.instructions.trim().to_string(),
        status: ExamStatus::Draft,
        start_at: input.start_at,
        end_at: input.end_at,
        duration_minutes: input.duration_minutes,
        max_attempts: input.max_attempts,
        pass_percentage: input.pass_percentage,
        eligibility: dedupe_eligibility(input.eligibility),
        result_visibility: input.result_visibility,
        results_released: false,
        shuffle_questions: input.shuffle_questions,
        shuffle_options: input.shuffle_options,
        marks_per_question: None,
        draft_question_ids: vec![],
        snapshot: vec![],
        total_marks: 0.0,
        published_at: None,
        created_by: admin_id.to_string(),
        created_at: now,
        updated_at: now,
    }
}

/* Sorts and removes duplicate student IDs from an eligibility configuration.
   Clears the student list entirely when eligibility applies to all students. */
fn dedupe_eligibility(mut e: Eligibility) -> Eligibility {
    e.student_ids.sort();
    e.student_ids.dedup();

    if e.mode == EligibilityMode::All {
        e.student_ids.clear();
    }

    e
}

/* Applies validated input to an existing examination while enforcing
   editing restrictions based on its current lifecycle status and whether
   students have already started attempts. */
pub fn apply_update(existing: Exam, input: ExamInput, has_attempts: bool, now: i64) -> AppResult<Exam> {
    validate_input(&input)?;

    match existing.status {
        /* Archived examinations cannot be modified. */
        ExamStatus::Archived => Err(AppError::conflict("archived examinations cannot be edited")),

        /* Draft examinations can be reconstructed from the supplied input.
           Preserve the existing draft paper selection and marks override. */
        ExamStatus::Draft => {
            let mut e = new_exam(input, &existing.created_by, existing.id.clone(), existing.created_at);
            e.marks_per_question = existing.marks_per_question;
            e.draft_question_ids = existing.draft_question_ids;
            e.updated_at = now;
            Ok(e)
        }

        /* Published examinations retain their existing paper snapshot.
           Only permitted examination metadata and configuration fields are updated. */
        ExamStatus::Published => {
            let eligibility = dedupe_eligibility(input.eligibility.clone());

            /* Once the examination has started, its start time cannot change. */
            if now >= existing.start_at && input.start_at != existing.start_at {
                return Err(AppError::conflict("the start date cannot change once the examination has started"));
            }

            /* Prevent changes to attempt-sensitive settings after students have
               started attempts. Increasing the attempt limit remains permitted. */
            if has_attempts {
                let locked_changed = input.duration_minutes != existing.duration_minutes
                    || input.max_attempts < existing.max_attempts
                    || (input.pass_percentage - existing.pass_percentage).abs() > f64::EPSILON
                    || input.shuffle_questions != existing.shuffle_questions
                    || input.shuffle_options != existing.shuffle_options;

                if locked_changed {
                    return Err(AppError::conflict(
                        "duration, pass mark, shuffling and a lower attempt limit cannot change after students have started attempts",
                    ));
                }
            }

            /* A published examination must have an end time later than the
               current timestamp when an update is applied. */
            if input.end_at <= now {
                return Err(AppError::bad("the end date must be in the future for a published examination"));
            }

            /* Apply the permitted updates while retaining the existing
               examination identity, creator, publication data, and snapshot. */
            let mut e = existing;
            e.title = input.title.trim().to_string();
            e.description = input.description.trim().to_string();
            e.instructions = input.instructions.trim().to_string();
            e.start_at = input.start_at;
            e.end_at = input.end_at;
            e.duration_minutes = input.duration_minutes;
            e.max_attempts = input.max_attempts;
            e.pass_percentage = input.pass_percentage;
            e.eligibility = eligibility;
            e.result_visibility = input.result_visibility;
            e.shuffle_questions = input.shuffle_questions;
            e.shuffle_options = input.shuffle_options;
            e.updated_at = now;
            Ok(e)
        }
    }
}

/* Determines the lifecycle phase exposed to users.
   Published examinations are classified by their configured start and end times. */
pub fn phase(exam: &Exam, now: i64) -> &'static str {
    match exam.status {
        ExamStatus::Draft => "draft",
        ExamStatus::Archived => "archived",
        ExamStatus::Published => {
            if now < exam.start_at {
                "upcoming"
            } else if now > exam.end_at {
                "closed"
            } else {
                "open"
            }
        }
    }
}

/* FR-32: Determines whether a student who has submitted an attempt may
   view their examination score and answers under the configured visibility policy. */
pub fn result_visible(exam: &Exam, now: i64, student_has_submitted: bool) -> bool {
    /* Results are never visible to students without a submitted attempt. */
    if !student_has_submitted {
        return false;
    }

    match exam.result_visibility {
        ResultVisibility::Immediate => true,
        ResultVisibility::AfterEnd => now > exam.end_at,
        ResultVisibility::Manual => exam.results_released,
    }
}

/* Checks whether a student satisfies the examination's eligibility configuration.
   All-mode examinations accept every student; selected-mode examinations
   require the student ID to appear in the configured list. */
pub fn is_eligible(exam: &Exam, student_id: &str) -> bool {
    match exam.eligibility.mode {
        EligibilityMode::All => true,
        EligibilityMode::Selected => exam.eligibility.student_ids.iter().any(|s| s == student_id),
    }
}

/* Unit tests for examination validation, creation, lifecycle, visibility,
   editing restrictions, and student eligibility rules. */
#[cfg(test)]
mod tests {
    use super::*;

    /* Creates a representative examination input used by the test cases. */
    fn input() -> ExamInput {
        ExamInput {
            title: "Midterm".into(),
            description: String::new(),
            instructions: String::new(),
            start_at: 1_000,
            end_at: 2_000,
            duration_minutes: 30,
            max_attempts: 1,
            pass_percentage: 40.0,
            eligibility: Eligibility { mode: EligibilityMode::All, student_ids: vec!["x".into()] },
            result_visibility: ResultVisibility::Immediate,
            shuffle_questions: true,
            shuffle_options: true,
        }
    }

    /* Constructs a representative published examination for lifecycle tests. */
    fn published() -> Exam {
        let mut e = new_exam(input(), "admin", "e1".into(), 0);
        e.status = ExamStatus::Published;
        e
    }

    /* Verifies that valid input passes and invalid scheduling, duration,
       and pass-percentage values are rejected. */
    #[test]
    fn validates_input() {
        assert!(validate_input(&input()).is_ok());

        let mut i = input();
        i.end_at = i.start_at;
        assert!(validate_input(&i).is_err());

        let mut i = input();
        i.duration_minutes = 0;
        assert!(validate_input(&i).is_err());

        let mut i = input();
        i.pass_percentage = 101.0;
        assert!(validate_input(&i).is_err());
    }

    /* Verifies that all-student eligibility removes any explicitly supplied
       student IDs during examination creation. */
    #[test]
    fn all_mode_clears_student_list() {
        let e = new_exam(input(), "admin", "e1".into(), 0);
        assert!(e.eligibility.student_ids.is_empty());
    }

    /* Verifies the upcoming, open, and closed phases of a published examination. */
    #[test]
    fn phases() {
        let e = published();
        assert_eq!(phase(&e, 500), "upcoming");
        assert_eq!(phase(&e, 1_500), "open");
        assert_eq!(phase(&e, 2_500), "closed");
    }

    /* Verifies immediate, after-end, and manual result visibility policies,
       including the requirement for a submitted attempt. */
    #[test]
    fn result_visibility_rules() {
        let mut e = published();

        assert!(!result_visible(&e, 1_500, false));
        assert!(result_visible(&e, 1_500, true));

        e.result_visibility = ResultVisibility::AfterEnd;
        assert!(!result_visible(&e, 1_500, true));
        assert!(result_visible(&e, 2_001, true));

        e.result_visibility = ResultVisibility::Manual;
        assert!(!result_visible(&e, 9_999, true));

        e.results_released = true;
        assert!(result_visible(&e, 1_500, true));
    }

    /* Verifies that published examination editing respects start-time and
       attempt-sensitive restrictions while permitting allowed updates. */
    #[test]
    fn published_exam_edit_restrictions() {
        let e = published();

        // Not started yet: everything may change.
        let mut i = input();
        i.start_at = 1_200;
        i.end_at = 5_000;
        i.duration_minutes = 45;
        assert!(apply_update(e.clone(), i, false, 500).is_ok());

        // Started: start date is locked.
        let mut i = input();
        i.start_at = 900;
        assert!(apply_update(e.clone(), i, false, 1_500).is_err());

        // Attempts exist: duration is locked but the end date can be extended.
        let mut i = input();
        i.duration_minutes = 60;
        assert!(apply_update(e.clone(), i, true, 1_500).is_err());

        let mut i = input();
        i.end_at = 9_000;
        assert!(apply_update(e, i, true, 1_500).is_ok());
    }

    /* Verifies that archived examinations reject update attempts. */
    #[test]
    fn archived_is_read_only() {
        let mut e = published();
        e.status = ExamStatus::Archived;
        assert!(apply_update(e, input(), false, 0).is_err());
    }

    /* Verifies eligibility checks for both all-student and selected-student modes. */
    #[test]
    fn eligibility_check() {
        let mut e = published();
        assert!(is_eligible(&e, "anyone"));

        e.eligibility = Eligibility { mode: EligibilityMode::Selected, student_ids: vec!["s1".into()] };
        assert!(is_eligible(&e, "s1"));
        assert!(!is_eligible(&e, "s2"));
    }
}
