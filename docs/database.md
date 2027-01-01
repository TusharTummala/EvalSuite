# EvalSuite database design

MongoDB database `evalsuite`. Every document has a stable string `id` (UUID v4) with a unique index; MongoDB's own `_id` is not used by the application. Timestamps are epoch milliseconds (`i64`), except `sessions.expires_at`, a BSON date so the TTL index can remove expired sessions.

| Collection | Main responsibility |
|---|---|
| `users` | Admin and student accounts (Argon2id hash, role, active flag, reset-token hash) |
| `subjects` | Subjects (unique name) |
| `categories` | Topics within a subject (unique per subject) |
| `questions` | Central question bank (MCQ / True-False, marks, negative marks, archived, usage_count) |
| `examinations` | Configuration, draft selection and the immutable published `snapshot` |
| `attempts` | Student attempt state, answers and the stored result |
| `sessions` | Server-side sessions (SHA-256 of the cookie token) |
| `audit_logs` | Important administrative actions |

## Rules

1. Published examinations keep an immutable snapshot of their questions.
2. Student answers are keyed by question id (`attempts.answers.<question_id>`).
3. Results live on the completed attempt (`score`, `correct`, `incorrect`, `unanswered`, `percentage`, `passed`, `subject_stats`); there is no separate results collection.
4. Questions used by examinations are archived, never hard-deleted (the API refuses to delete them).
5. Indexes cover every hot path (below).

## Indexes

| Collection | Index | Purpose |
|---|---|---|
| all | `{id}` unique | stable id lookups |
| `users` | `{email}` unique | login lookup, duplicate prevention |
| `users` | `{role, created_at}` | student listing |
| `users` | `{reset_token_hash}` | password reset |
| `subjects` | `{name}` unique | |
| `categories` | `{subject_id, name}` unique | |
| `questions` | `{archived, subject_id, category_id, difficulty}` | question filtering |
| `questions` | `{created_at}` | default sort |
| `examinations` | `{status, start_at, end_at}` | availability |
| `attempts` | `{exam_id, student_id, attempt_no}` unique | attempt numbering, no duplicates |
| `attempts` | `{exam_id, student_id}` unique, partial `status == in_progress` | one active attempt per student per exam |
| `attempts` | `{student_id, started_at}` | student history |
| `attempts` | `{exam_id, status, scored}` | results / leaderboard |
| `attempts` | `{status, deadline_at}` | auto-submit sweeper |
| `sessions` | `{user_id}`; TTL on `{expires_at}` | revocation; automatic expiry |
| `audit_logs` | `{created_at}` | newest first |

## Example: `examinations` (published)

```json
{
  "id": "…", "title": "Algebra quiz", "status": "published",
  "start_at": 1767225600000, "end_at": 1767312000000,
  "duration_minutes": 30, "max_attempts": 1, "pass_percentage": 50,
  "eligibility": { "mode": "all", "student_ids": [] },
  "result_visibility": "immediate", "results_released": false,
  "shuffle_questions": true, "shuffle_options": true,
  "snapshot": [{ "question_id": "…", "kind": "mcq", "text": "…",
                 "options": [{ "id": "a", "text": "…" }], "correct_option_id": "a",
                 "subject_id": "…", "subject_name": "Mathematics",
                 "difficulty": "easy", "marks": 2, "negative_marks": 0.5 }],
  "total_marks": 6
}
```

## Example: `attempts`

```json
{
  "id": "…", "exam_id": "…", "student_id": "…", "attempt_no": 1,
  "status": "submitted", "started_at": 1767226000000, "deadline_at": 1767227800000,
  "question_order": ["q3", "q1", "q2"],
  "option_orders": { "q1": ["c", "a", "b"] },
  "answers": { "q1": { "selected_option_id": "a", "marked_for_review": false, "updated_at": 1767226100000 } },
  "submitted_at": 1767226900000, "submit_reason": "manual", "scored": true,
  "score": 3.5, "total_marks": 6, "correct": 2, "incorrect": 1, "unanswered": 0,
  "percentage": 58.33, "passed": true, "time_taken_secs": 900
}
```
