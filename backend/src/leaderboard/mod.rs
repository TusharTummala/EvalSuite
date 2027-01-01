
/*
============================================================================
Examination Leaderboard
============================================================================

Computes an examination-wise leaderboard using each student's best
submitted and scored attempt.

Responsibilities:
  - Select the best attempt for each student.
  - Resolve ties using score, completion time, and submission time.
  - Sort students into leaderboard order.
  - Assign competition ranks, allowing tied students to share a rank.
  - Retrieve student names and construct leaderboard response records.

============================================================================
*/

use crate::attempts::repository as attempts_repo;
use crate::database::{models::Attempt, Db};
use crate::errors::AppResult;
use crate::users::repository as users_repo;
use serde::Serialize;
use std::collections::HashMap;

/* Serializable leaderboard entry containing a student's ranking,
   best attempt details, score, and examination performance. */
#[derive(Serialize, Clone, Debug)]
pub struct LeaderRow {
    pub rank: usize,
    pub student_id: String,
    pub name: String,
    pub attempt_no: i64,
    pub score: f64,
    pub total_marks: f64,
    pub percentage: f64,
    pub passed: bool,
    pub time_taken_secs: i64,
}

/* Selects the best attempt for each student and sorts the resulting attempts.
   Higher scores take priority, followed by shorter completion times and
   earlier submission times. Students with identical comparison values
   are ordered by student ID for deterministic output. */
pub fn rank_best_attempts(attempts: Vec<Attempt>) -> Vec<Attempt> {
    /* Determines whether attempt a is better than attempt b.
       A missing submission timestamp is treated as the latest possible time. */
    fn better(a: &Attempt, b: &Attempt) -> bool {
        (a.score, -a.time_taken_secs, -a.submitted_at.unwrap_or(i64::MAX))
            .partial_cmp(&(b.score, -b.time_taken_secs, -b.submitted_at.unwrap_or(i64::MAX)))
            == Some(std::cmp::Ordering::Greater)
    }

    /* Retain only the best attempt encountered for each student ID. */
    let mut best: HashMap<String, Attempt> = HashMap::new();

    for a in attempts {
        match best.get(&a.student_id) {
            Some(current) if !better(&a, current) => {}
            _ => {
                best.insert(a.student_id.clone(), a);
            }
        }
    }

    /* Convert the selected attempts into a vector and sort by leaderboard
       criteria, using student ID as the final deterministic tie-breaker. */
    let mut v: Vec<Attempt> = best.into_values().collect();

    v.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(a.time_taken_secs.cmp(&b.time_taken_secs))
            .then(a.submitted_at.cmp(&b.submitted_at))
            .then(a.student_id.cmp(&b.student_id))
    });

    v
}

/* Assigns competition ranks to an already sorted attempt list.
   Students with identical scores and completion times share a rank,
   and subsequent ranks account for the number of preceding students. */
pub fn assign_ranks(sorted: &[Attempt]) -> Vec<usize> {
    let mut ranks = Vec::with_capacity(sorted.len());

    for (i, a) in sorted.iter().enumerate() {
        if i > 0 && sorted[i - 1].score == a.score && sorted[i - 1].time_taken_secs == a.time_taken_secs {
            ranks.push(ranks[i - 1]);
        } else {
            ranks.push(i + 1);
        }
    }

    ranks
}

/* Computes the leaderboard for an examination.
   Retrieves scored attempts, selects each student's best attempt, assigns
   competition ranks, and resolves student names for the response.
   Uses "Unknown" when a student's name is unavailable. */
pub async fn compute(db: &Db, exam_id: &str) -> AppResult<Vec<LeaderRow>> {
    /* Retrieve submitted attempts that have been scored for this examination. */
    let attempts = attempts_repo::list_scored_for_exam(db, exam_id).await?;

    /* Select and sort the best attempt for each student. */
    let sorted = rank_best_attempts(attempts);

    /* Calculate competition ranks corresponding to the sorted attempts. */
    let ranks = assign_ranks(&sorted);

    /* Collect student IDs for a single bulk name lookup. */
    let ids: Vec<String> = sorted.iter().map(|a| a.student_id.clone()).collect();
    let names = users_repo::names_by_ids(db, &ids).await?;

    /* Combine attempt details, ranks, and resolved student names into
       the final leaderboard response. */
    Ok(sorted
        .into_iter()
        .zip(ranks)
        .map(|(a, rank)| LeaderRow {
            rank,
            name: names.get(&a.student_id).map(|n| n.0.clone()).unwrap_or_else(|| "Unknown".into()),
            student_id: a.student_id,
            attempt_no: a.attempt_no,
            score: a.score,
            total_marks: a.total_marks,
            percentage: a.percentage,
            passed: a.passed,
            time_taken_secs: a.time_taken_secs,
        })
        .collect())
}

/* Unit tests for best-attempt selection and competition ranking. */
#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::models::AttemptStatus;

    /* Constructs a submitted and scored attempt with the supplied student,
       attempt number, score, completion time, and submission timestamp. */
    fn attempt(student: &str, no: i64, score: f64, time: i64, at: i64) -> Attempt {
        Attempt {
            id: format!("{student}-{no}"),
            exam_id: "e".into(),
            student_id: student.into(),
            attempt_no: no,
            status: AttemptStatus::Submitted,
            started_at: 0,
            deadline_at: 0,
            question_order: vec![],
            option_orders: HashMap::new(),
            answers: HashMap::new(),
            submitted_at: Some(at),
            submit_reason: None,
            scored: true,
            score,
            total_marks: 10.0,
            correct: 0,
            incorrect: 0,
            unanswered: 0,
            percentage: score * 10.0,
            passed: true,
            subject_stats: vec![],
            time_taken_secs: time,
        }
    }

    /* Verifies that only each student's best attempt is retained,
       faster completion breaks score ties, and identical score/time
       combinations receive the same competition rank. */
    #[test]
    fn keeps_best_attempt_per_student_and_ranks_with_ties() {
        let attempts = vec![
            attempt("a", 1, 4.0, 100, 1),
            attempt("a", 2, 8.0, 300, 2),
            attempt("b", 1, 8.0, 200, 3),
            attempt("c", 1, 8.0, 200, 4),
            attempt("d", 1, 2.0, 50, 5),
        ];

        let ranked = rank_best_attempts(attempts);
        let order: Vec<_> = ranked.iter().map(|a| a.student_id.as_str()).collect();

        assert_eq!(order, vec!["b", "c", "a", "d"]);
        assert_eq!(ranked.iter().find(|a| a.student_id == "a").unwrap().attempt_no, 2);
        assert_eq!(assign_ranks(&ranked), vec![1, 1, 3, 4]);
    }
}
