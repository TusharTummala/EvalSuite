
/*
 =============================================================================
 Student-Facing Attempt and Result Views
 =============================================================================

 Defines the serialized representations returned to students during and
 after an examination attempt.

 Responsibilities:
   - Expose examination questions in the student's assigned order.
   - Preserve the configured option ordering for each question.
   - Provide server time for client-side clock synchronization.
   - Exclude correct answers and explanations from active attempt views.
   - Apply examination result-visibility rules before exposing results.
   - Provide score summaries and question-level review information
     when results are available.
   - Verify answer-key protection and result visibility through unit tests.

 =============================================================================
*/

use crate::database::models::*;
use crate::examinations::rules;
use crate::scoring::evaluate;
use serde::Serialize;
use std::collections::HashMap;

/*
 Represents a question as presented to a student during an examination.

 Contains the question content, available options, marking configuration,
 and subject information without exposing the correct answer or explanation.
*/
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

/*
 Represents the complete in-progress examination view returned to a student.

 Includes attempt metadata, the server timestamp, ordered questions,
 and the student's saved answers without exposing the answer key.
*/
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

/*
 Builds the student-facing view of an active examination attempt.

 Resolves questions using the attempt's stored question order and options
 using its stored option order, falling back to the authored option order
 when no custom ordering is available.
*/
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

/*
 Represents an individual question in the post-examination review.

 Includes the student's selected answer, correct answer, explanation,
 evaluation outcome, awarded marks, and review status.
*/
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

/*
 Represents the overall examination performance summary.

 Contains the student's score, percentage, pass status, question counts,
 and subject-wise performance statistics.
*/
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

/*
 Represents the complete result response returned to a student.

 Includes attempt metadata and result-visibility information.
The summary and question review are optional so unavailable results
do not expose scoring details prematurely.
*/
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

/*
 Builds the student-facing examination result.

 Applies the examination's result-visibility policy before including
 the score summary and question review. When results are unavailable,
 returns an explanatory message without exposing scoring information.
*/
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

    /*
     Creates a published examination fixture for student-view tests.

     Configures a manually released result policy and a single MCQ
     containing a correct answer and explanation for visibility checks.
    */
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

    /*
     Verifies that the in-progress attempt representation does not
     serialize the correct answer identifier or question explanation.
    */
    #[test]
    fn running_attempt_view_never_leaks_the_answer_key() {
        let e = exam();
        let a = build_attempt(&e, "s", 1, 0, &mut StdRng::seed_from_u64(1));
        let json = serde_json::to_string(&attempt_view(&e, &a, 0)).unwrap();
        assert!(!json.contains("correct_option_id"));
        assert!(!json.contains("because"));
    }

    /*
     Verifies that unreleased manual results expose neither the score
     summary nor the question review, and that releasing results makes
     the correct answer available in the review representation.
    */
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
