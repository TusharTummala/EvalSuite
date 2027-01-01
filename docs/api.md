# EvalSuite REST API

Base URL: `/api/v1`. Interactive documentation (Swagger UI) is served by the backend at `/api/docs`; the OpenAPI document is at `/api/openapi.json`.

* Authentication: HttpOnly session cookie `evalsuite_session`, set by `POST /auth/login` (or `/auth/register`).
* Timestamps are epoch milliseconds (UTC).
* Errors: `{ "error": { "code": "...", "message": "..." } }` with the matching HTTP status (400, 401, 403, 404, 409, 429, 500).
* Lists accept `page` (default 1) and `limit` (default 20, max 100) and return `{ items, total, page, limit }`.
* State-changing requests that carry an `Origin` header must come from `FRONTEND_ORIGIN`.


## System

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/health` | public | Health check |

## Auth

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/auth/register` | public | Register a student account and sign in |
| `POST` | `/auth/login` | public | Sign in (admin or student); sets the session cookie |
| `POST` | `/auth/logout` | public | Sign out and revoke the current session |
| `GET` | `/auth/me` | any user | Current user |
| `POST` | `/auth/forgot-password` | public | Request a password reset token |
| `POST` | `/auth/reset-password` | public | Set a new password using a reset token |
| `PUT` | `/auth/profile` | any user | Update own profile |
| `PUT` | `/auth/password` | any user | Change own password (revokes other sessions) |
| `POST` | `/auth/sessions/revoke-all` | any user | Sign out everywhere else |

## Students

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/admin/students` | admin | List students (search, active, page, limit) |
| `POST` | `/admin/students` | admin | Create a student |
| `GET` | `/admin/students/options` | admin | All active students (id, name, email) |
| `GET` | `/admin/students/{id}` | admin | Get a student |
| `PUT` | `/admin/students/{id}` | admin | Update name, email or active flag |
| `POST` | `/admin/students/{id}/password` | admin | Set a student's password |

## Catalogue

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/subjects` | any user | List subjects |
| `POST` | `/admin/subjects` | admin | Create a subject |
| `PUT` | `/admin/subjects/{id}` | admin | Update a subject |
| `DELETE` | `/admin/subjects/{id}` | admin | Delete a subject without questions |
| `GET` | `/categories` | any user | List categories (optional subject_id) |
| `POST` | `/admin/categories` | admin | Create a category |
| `PUT` | `/admin/categories/{id}` | admin | Rename a category |
| `DELETE` | `/admin/categories/{id}` | admin | Delete a category without questions |

## Question bank

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/admin/questions` | admin | Search, filter, sort and page questions |
| `POST` | `/admin/questions` | admin | Create a question (MCQ or True/False) |
| `GET` | `/admin/questions/{id}` | admin | Get a question and where it is used |
| `PUT` | `/admin/questions/{id}` | admin | Edit a question |
| `DELETE` | `/admin/questions/{id}` | admin | Delete a never-used question |
| `POST` | `/admin/questions/{id}/archive` | admin | Archive a question |
| `POST` | `/admin/questions/{id}/restore` | admin | Restore an archived question |
| `POST` | `/admin/questions/import` | admin | Bulk import (JSON rows, up to 1000) |
| `GET` | `/admin/questions/export` | admin | Bulk export as CSV or JSON |

## Examinations

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/admin/exams` | admin | List examinations |
| `POST` | `/admin/exams` | admin | Create a draft examination |
| `POST` | `/admin/exams/generate-paper` | admin | Auto-select questions (preview only) |
| `GET` | `/admin/exams/{id}` | admin | Get an examination |
| `PUT` | `/admin/exams/{id}` | admin | Edit an examination |
| `DELETE` | `/admin/exams/{id}` | admin | Delete a draft examination |
| `PUT` | `/admin/exams/{id}/paper` | admin | Set the draft paper (manual selection) |
| `GET` | `/admin/exams/{id}/preview` | admin | Preview the paper |
| `POST` | `/admin/exams/{id}/publish` | admin | Publish and freeze the paper snapshot |
| `POST` | `/admin/exams/{id}/archive` | admin | Archive an examination |
| `POST` | `/admin/exams/{id}/release-results` | admin | Release results to students |

## Results

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/admin/exams/{id}/results` | admin | All scored attempts |
| `GET` | `/admin/exams/{id}/results/export` | admin | Export results as CSV |
| `GET` | `/admin/exams/{id}/analytics` | admin | Score distribution and per-question accuracy |
| `GET` | `/admin/exams/{id}/leaderboard` | admin | Leaderboard |

## System

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/admin/dashboard` | admin | Dashboard counters |
| `GET` | `/admin/audit-logs` | admin | Audit log |

## Student

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/student/exams` | student | Examinations available to me |
| `GET` | `/student/exams/{id}` | student | Examination details and instructions |
| `POST` | `/student/exams/{id}/start` | student | Start or resume an attempt |
| `GET` | `/student/exams/{id}/leaderboard` | student | Leaderboard (when results are visible) |
| `GET` | `/student/attempts` | student | My examination history |
| `GET` | `/student/attempts/{id}` | student | Attempt state with questions and saved answers |
| `PUT` | `/student/attempts/{id}/answers/{question_id}` | student | Autosave / clear / flag an answer |
| `POST` | `/student/attempts/{id}/submit` | student | Submit (idempotent) |
| `GET` | `/student/attempts/{id}/result` | student | Result and answer review |
| `GET` | `/student/analytics` | student | My performance analytics |

## Notes on selected endpoints

* **Questions** accept `{ kind, text, options[], correct_index | correct_answer, explanation, subject_id, category_id, difficulty, marks, negative_marks }`. MCQs have 2-6 options; True/False questions take `correct_answer` (boolean).
* **Bulk import** takes `{ items: [{ kind, text, options[], correct, subject, category, difficulty, marks, negative_marks, explanation }] }` where `correct` is the 1-based option number (MCQ) or `true`/`false`. Subjects and categories are created by name when missing. The export endpoint produces the same shape (CSV columns `option_1..option_6`).
* **Paper generation** (`POST /admin/exams/generate-paper`) takes `{ subject_id?, category_ids[], total_questions, easy_pct, medium_pct, hard_pct, marks_per_question? }` (percentages must total 100) and returns the selected questions without saving them. Save a paper with `PUT /admin/exams/{id}/paper { question_ids[], marks_per_question? }`.
* **Publishing** freezes an immutable snapshot of the paper and increments each question's `usage_count`.
* **Autosave**: `PUT /student/attempts/{id}/answers/{question_id}` with `{ selected_option_id: string | null, marked_for_review?: boolean }`. It is rejected with `409` once the attempt is submitted.
* **Submit** is idempotent: the first call scores the attempt, later calls return the stored result. Attempts that pass their deadline are submitted automatically by a server-side sweeper every 20 seconds.
* **Result visibility** (`immediate`, `after_end`, `manual`) decides when `GET /student/attempts/{id}/result` and the leaderboard reveal scores.
