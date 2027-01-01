use criterion::{black_box, criterion_group, criterion_main, Criterion};
use evalsuite::database::models::{AnswerState, Difficulty, QuestionKind, QuestionOption, SnapshotQuestion};
use evalsuite::scoring::score_attempt;
use std::collections::HashMap;

fn paper(n: usize) -> (Vec<SnapshotQuestion>, HashMap<String, AnswerState>) {
    let mut questions = Vec::with_capacity(n);
    let mut answers = HashMap::new();
    for i in 0..n {
        let id = format!("q{i}");
        questions.push(SnapshotQuestion {
            question_id: id.clone(),
            kind: QuestionKind::Mcq,
            text: "question".into(),
            options: ["a", "b", "c", "d"]
                .iter()
                .map(|o| QuestionOption { id: o.to_string(), text: o.to_uppercase() })
                .collect(),
            correct_option_id: "a".into(),
            explanation: String::new(),
            subject_id: format!("s{}", i % 5),
            subject_name: format!("Subject {}", i % 5),
            difficulty: Difficulty::Medium,
            marks: 2.0,
            negative_marks: 0.5,
        });
        if i % 4 != 0 {
            answers.insert(
                id,
                AnswerState { selected_option_id: Some(if i % 3 == 0 { "b" } else { "a" }.into()), marked_for_review: false, updated_at: 0 },
            );
        }
    }
    (questions, answers)
}

fn bench_scoring(c: &mut Criterion) {
    for n in [50usize, 200, 1000] {
        let (questions, answers) = paper(n);
        c.bench_function(&format!("score_attempt/{n}_questions"), |b| {
            b.iter(|| score_attempt(black_box(&questions), black_box(&answers), 40.0))
        });
    }
}

criterion_group!(benches, bench_scoring);
criterion_main!(benches);
