//! Examination-wise leaderboard (FR-49): each student's best attempt, ranked.

use crate::attempts::repository as attempts_repo;
use crate::database::{models::Attempt, Db};
use crate::errors::AppResult;
use crate::users::repository as users_repo;
use serde::Serialize;
use std::collections::HashMap;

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

/// Keep each student's best attempt (highest score, then fastest, then earliest) and rank them.
/// Students with identical score and time share a rank (competition ranking: 1, 2, 2, 4).
pub fn rank_best_attempts(attempts: Vec<Attempt>) -> Vec<Attempt> {
    fn better(a: &Attempt, b: &Attempt) -> bool {
        (a.score, -a.time_taken_secs, -a.submitted_at.unwrap_or(i64::MAX))
            .partial_cmp(&(b.score, -b.time_taken_secs, -b.submitted_at.unwrap_or(i64::MAX)))
            == Some(std::cmp::Ordering::Greater)
    }
    let mut best: HashMap<String, Attempt> = HashMap::new();
    for a in attempts {
        match best.get(&a.student_id) {
            Some(current) if !better(&a, current) => {}
            _ => {
                best.insert(a.student_id.clone(), a);
            }
        }
    }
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

pub async fn compute(db: &Db, exam_id: &str) -> AppResult<Vec<LeaderRow>> {
    let attempts = attempts_repo::list_scored_for_exam(db, exam_id).await?;
    let sorted = rank_best_attempts(attempts);
    let ranks = assign_ranks(&sorted);
    let ids: Vec<String> = sorted.iter().map(|a| a.student_id.clone()).collect();
    let names = users_repo::names_by_ids(db, &ids).await?;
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::models::AttemptStatus;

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
