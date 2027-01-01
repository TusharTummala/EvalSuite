/*
============================================================================
Scoring Performance Benchmarks
============================================================================

Purpose:
  Benchmarks the performance of EvalSuite's exam-scoring engine using
  synthetic question papers of varying sizes.

Functionality:
  - Generates MCQ question papers with predefined scoring configurations.
  - Generates student responses covering correct, incorrect, and unanswered
    questions.
  - Measures the execution time of the score_attempt function.
  - Evaluates scoring performance across small, medium, and large papers.

Benchmark Scenarios:
  - 50 questions
  - 200 questions
  - 1,000 questions

Notes:
  Question-paper generation is performed outside the timed benchmark to
  ensure that measurements reflect scoring execution rather than test-data
  construction.

============================================================================
*/


use criterion::{black_box, criterion_group, criterion_main, Criterion};
use evalsuite::database::models::{
    AnswerState, Difficulty, QuestionKind, QuestionOption, SnapshotQuestion,
};
use evalsuite::scoring::score_attempt;
use std::collections::HashMap;


/*
Generates a synthetic question paper and its corresponding student answers.

Each question contains four options, a predefined correct answer, subject
metadata, medium difficulty, and a fixed marking configuration.

Student responses are distributed across correct, incorrect, and unanswered
questions to provide a consistent workload for performance benchmarking.

Arguments:
  n - Number of MCQ questions to generate.

Returns:
  A tuple containing:
    - A vector of generated snapshot questions.
    - A hash map associating question IDs with their corresponding answer states.
*/

    fn paper(n: usize) -> (Vec<SnapshotQuestion>, HashMap<String, AnswerState>) {
        let mut questions = Vec::with_capacity(n);
        let mut answers = HashMap::new();

        for i in 0..n {
            let id = format!("q{i}");

            // Create a four-option MCQ with predefined correctness and marking data.
                questions.push(SnapshotQuestion {
                    question_id: id.clone(),
                    kind: QuestionKind::Mcq,
                    text: "question".into(),
                    options: ["a", "b", "c", "d"]
                        .iter()
                        .map(|o| QuestionOption {
                            id: o.to_string(),
                            text: o.to_uppercase(),
                        })
                        .collect(),
                    correct_option_id: "a".into(),
                    explanation: String::new(),
                    subject_id: format!("s{}", i % 5),
                    subject_name: format!("Subject {}", i % 5),
                    difficulty: Difficulty::Medium,
                    marks: 2.0,
                    negative_marks: 0.5,
                });

            // Leave every fourth question unanswered. For the remaining questions,
            // generate correct or incorrect selections using a deterministic pattern.
                if i % 4 != 0 {
                    answers.insert(
                        id,
                        AnswerState {
                            selected_option_id: Some(
                                if i % 3 == 0 { "b" } else { "a" }.into(),
                            ),
                            marked_for_review: false,
                            updated_at: 0,
                        },
                    );
                }
        }

        (questions, answers)
    }


/*
    Benchmarks the execution performance of the exam-scoring engine.

    Runs the scoring operation against question papers of increasing sizes
    to evaluate how execution time changes with the number of questions.

    Test data is generated before each benchmark begins, keeping question
    construction and answer generation outside the measured operation.

    Arguments:
        c - Mutable Criterion benchmark context used to register and execute
            the scoring performance benchmarks.
*/

    fn bench_scoring(c: &mut Criterion) {
        for n in [50usize, 200, 1000] {
            let (questions, answers) = paper(n);

            c.bench_function(&format!("score_attempt/{n}_questions"), |b| {
                b.iter(|| {
                    // Black-box inputs to reduce the impact of compiler
                    // optimizations on the benchmark measurement.
                    score_attempt(black_box(&questions), black_box(&answers), 40.0)
                })
            });
        }
    }


// Register the scoring benchmark group with Criterion.
    criterion_group!(benches, bench_scoring);


// Provide the entry point for executing the registered benchmarks.
    criterion_main!(benches);
