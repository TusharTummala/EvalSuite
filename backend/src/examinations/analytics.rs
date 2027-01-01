
/*
============================================================================
Examination Analytics
============================================================================

Computes examination-level statistics and per-question performance metrics
for administrative reporting (FR-50).

Responsibilities:
  - Summarize attempt and unique student counts.
  - Calculate average, highest, and lowest examination percentages.
  - Calculate the pass rate and average completion time.
  - Group examination scores into percentage ranges.
  - Measure correct, incorrect, and unanswered responses per question.

============================================================================
*/

use crate::api::common::round2;
use crate::database::models::{Attempt, Exam};
use crate::scoring::{evaluate, Outcome};
use serde::Serialize;
use std::collections::HashSet;

/* Represents the number of examination attempts within a percentage range. */
#[derive(Serialize, Debug)]
pub struct Bucket {
    pub range: String,
    pub count: usize,
}

/* Stores response counts and accuracy metrics for an individual question. */
#[derive(Serialize, Debug)]
pub struct QuestionStat {
    pub question_id: String,
    pub text: String,
    pub difficulty: String,
    pub correct: usize,
    pub incorrect: usize,
    pub unanswered: usize,

    /* Percentage of attempts that answered this question correctly. */
    pub accuracy: f64,
}

/* Contains aggregated examination performance and question-level statistics. */
#[derive(Serialize, Debug)]
pub struct ExamAnalytics {
    pub attempts: usize,
    pub students: usize,
    pub average_percentage: f64,
    pub highest_percentage: f64,
    pub lowest_percentage: f64,
    pub pass_rate: f64,
    pub average_time_secs: f64,
    pub distribution: Vec<Bucket>,
    pub questions: Vec<QuestionStat>,
}

/* Computes aggregate examination analytics from the published exam snapshot and its attempts. */
pub fn compute(exam: &Exam, attempts: &[Attempt]) -> ExamAnalytics {
    /* Count attempts and identify the distinct students represented in them. */
    let n = attempts.len();
    let students: HashSet<&str> = attempts.iter().map(|a| a.student_id.as_str()).collect();

    /* Initialize ten score ranges covering percentages from 0 through 100. */
    let mut distribution: Vec<Bucket> = (0..10)
        .map(|i| Bucket {
            range: if i == 9 { "90-100".into() } else { format!("{}-{}", i * 10, i * 10 + 9) },
            count: 0,
        })
        .collect();

    /* Assign each attempt to its corresponding percentage range. */
    for a in attempts {
        let idx = ((a.percentage / 10.0).floor() as usize).min(9);
        distribution[idx].count += 1;
    }

    /* Calculate response counts and accuracy for every question in the exam snapshot. */
    let questions = exam
        .snapshot
        .iter()
        .map(|q| {
            let (mut c, mut w, mut u) = (0usize, 0usize, 0usize);

            /* Evaluate each attempt's response against the question's scoring rules. */
            for a in attempts {
                match evaluate(q, a.answers.get(&q.question_id)).0 {
                    Outcome::Correct => c += 1,
                    Outcome::Incorrect => w += 1,
                    Outcome::Unanswered => u += 1,
                }
            }

            QuestionStat {
                question_id: q.question_id.clone(),
                text: q.text.clone(),
                difficulty: q.difficulty.as_str().to_string(),
                correct: c,
                incorrect: w,
                unanswered: u,
                accuracy: if n > 0 { round2(c as f64 * 100.0 / n as f64) } else { 0.0 },
            }
        })
        .collect();

    /* Use a nonzero denominator for aggregate calculations when attempts are empty. */
    let nf = n.max(1) as f64;

    /* Assemble the final analytics response, handling empty attempt collections explicitly. */
    ExamAnalytics {
        attempts: n,
        students: students.len(),
        average_percentage: if n > 0 { round2(attempts.iter().map(|a| a.percentage).sum::<f64>() / nf) } else { 0.0 },
        highest_percentage: attempts.iter().map(|a| a.percentage).fold(0.0, f64::max),
        lowest_percentage: if n > 0 { attempts.iter().map(|a| a.percentage).fold(f64::MAX, f64::min) } else { 0.0 },
        pass_rate: if n > 0 { round2(attempts.iter().filter(|a| a.passed).count() as f64 * 100.0 / nf) } else { 0.0 },
        average_time_secs: if n > 0 { round2(attempts.iter().map(|a| a.time_taken_secs as f64).sum::<f64>() / nf) } else { 0.0 },
        distribution,
        questions,
    }
}
