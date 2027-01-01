# EvalSuite architecture

```
 Browser ──► Next.js (App Router, :3000) ──/api/* rewrite──► Rust + Axum API (:8080) ──► MongoDB (:27017)
              Server Components guard routes                     owns all business logic        persistent data
              Client Components: interactive UI                  repository modules only
```

## Principles

* **Rust owns the business logic.** The frontend never talks to MongoDB and contains no scoring, eligibility or timing rules; it renders what the API returns.
* **Same-origin API.** `next.config.ts` rewrites `/api/*` to the backend, so the session cookie is first-party (`HttpOnly`, `SameSite=Lax`, `Secure` when `COOKIE_SECURE=true`).
* **Server Components by default.** Layouts (`(admin)`, `(student)`, `(auth)`, `exam`) are Server Components that resolve the user server-side (`lib/server.ts`) and redirect by role. Only interactive pages/components use `"use client"`. `proxy.ts` is a cheap first gate that redirects cookie-less requests to `/login`.
* **Defence in depth.** Every API call re-validates the session server-side and checks the role through extractors (`AuthUser`, `AdminUser`, `StudentUser`).

## Backend modules (`backend/src`)

| Module | Responsibility |
|---|---|
| `config` | Environment configuration |
| `errors` | `AppError` and the JSON error envelope |
| `database` | Connection, typed collections, models, indexes |
| `middleware` | Auth extractors, origin (CSRF) check, security headers |
| `auth` | Argon2id hashing, sessions, login throttling, registration, reset, profile |
| `users` | Admin management of students, first-admin seeding |
| `subjects`, `categories` | Catalogue |
| `question_bank` | Question CRUD, validation (`builder`), import/export, usage tracking |
| `examinations` | Exam rules (`rules`), paper generation (`generator`), lifecycle, admin results/analytics |
| `attempts` | Student flow: start/resume, autosave, atomic submit, auto-submit sweeper, result views |
| `scoring` | Pure scoring functions (unit-tested, benchmarked with Criterion) |
| `leaderboard` | Best-attempt ranking with ties |
| `api` | Router assembly, health, dashboard, audit log, OpenAPI/Swagger |

Each data module follows the same shape: `mod.rs` (routes) → `handlers.rs` (HTTP, validation, orchestration) → `repository.rs` (the only place that issues MongoDB queries). Pure logic lives in separately testable files (`builder.rs`, `generator.rs`, `rules.rs`, `view.rs`, `scoring`).

## Key design decisions

### Published papers are immutable snapshots
Publishing copies every selected question (text, options, answer key, marks, subject name) into `examinations.snapshot`. Editing or archiving a bank question later never changes a published paper, attempts or results. The publish is a single conditional update (`status == draft`), so concurrent publishes cannot double-count `usage_count`.

### Attempts are safe under retries, races and disconnects
* Two unique indexes protect against duplicate starts: `(exam_id, student_id, attempt_no)` and a partial unique index allowing **one `in_progress` attempt per student per exam**. A racing second "start" receives the winner's attempt (resume).
* Answers are written with `$set answers.<question_id>` filtered on `status == in_progress`, so a late autosave can never modify a submitted attempt.
* Submit is an atomic `in_progress → submitted` `find_one_and_update`. Only the winner scores the attempt; everyone else gets the stored result (idempotent). Scoring is idempotent too, and a background sweeper (every 20 s) finishes anything interrupted and **auto-submits expired attempts** even if the browser never returns.
* The deadline is `min(started_at + duration, exam.end_at)`, enforced by the server (5 s grace for network latency). The browser timer is corrected using the server clock returned with the attempt.
* The browser queues failed saves and retries every 4 s and on the `online` event; refreshing the page reloads the saved answers from the server (FR-43).

### Result visibility
`immediate`, `after_end` or `manual` (admin releases). Until visible, the API returns no score, no answer key and no review — the running-attempt view never contains the answer key at all (unit-tested).

### Transactions
The design does not need multi-document transactions: each operation that must be atomic touches a single document (publish, submit, autosave), and uniqueness is enforced by indexes. The local MongoDB therefore runs standalone; a replica set is only needed if future features require cross-document transactions.

### Security
* Argon2id (19 MiB, 2 iterations) hashing on the blocking thread pool; a dummy verification equalises timing for unknown e-mails.
* Opaque 256-bit session tokens; only their SHA-256 is stored; TTL index expires sessions; password change/reset and disabling a student revoke sessions.
* Password reset tokens are single-use, 30 minutes, stored hashed. No e-mail provider is included (paid external services are out of scope): tokens are logged and, in development only, returned by the API.
* Login throttling per e-mail, CSRF origin check, strict CORS, `nosniff`/`DENY`/`no-referrer` headers, regex-escaped search input, CSV formula-injection guard, server-side validation of every input, uniform "invalid email or password" response.

## Testing
* **Backend unit tests** (34): scoring, generator, exam rules, leaderboard ranking, attempt building, answer-key leak guard, validators, limiter, sessions, password hashing, OpenAPI table.
* **Backend end-to-end** (`tests/e2e_api.rs`): drives the real router against a real MongoDB through the whole lifecycle; runs when `MONGODB_URI_TEST` is set.
* **Criterion benchmark** (`benches/scoring.rs`).
* **Frontend**: Vitest for libraries (`tests/`), Playwright smoke tests (`e2e/`).
