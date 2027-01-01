# EvalSuite

**Prepare. Assess. Evaluate.** — a full-stack Examination Management System: question banks, paper generation, timed exams with autosave, automatic scoring, results and analytics.

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind CSS 4, shadcn/ui-style components (Radix), Lucide, Motion, React Hook Form + Zod, TanStack Query |
| Backend | Rust, Axum 0.8, Tokio, Serde |
| Database | MongoDB (official Rust driver) |
| Auth | Argon2id, HttpOnly session cookies, server-side sessions, role-based access |
| API docs | OpenAPI + Swagger UI at `/api/docs` |
| Tests | Rust tests, Criterion, Vitest, Playwright |

## Quick start (Fedora)

```bash
./scripts/setup-fedora.sh        # installs toolchain + dependencies (read it first)

docker compose up -d mongo       # 1) database
cd backend  && cargo run         # 2) API on :8080
cd frontend && npm run dev       # 3) web app on :3000
```

Open <http://localhost:3000>. The first administrator is created on startup from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (default `admin@evalsuite.local` / `Admin@12345`) — **change it after signing in** (Profile → Change password). Students register themselves, or an admin creates them.

Run everything in containers instead: `docker compose up -d --build`.

### Manual setup

```bash
# prerequisites: Rust (rustup), Node.js 22+, MongoDB 7 (or Docker)
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
cd backend && cargo run
cd frontend && npm install && npm run dev
```

## Using it

1. **Admin** → *Subjects* → add a subject and categories.
2. *Question bank* → add questions (or *Import* a CSV/JSON; *Download CSV template* in the dialog).
3. *Examinations* → *New examination* → set schedule, duration, attempts, pass mark, eligibility, result visibility.
4. *Paper* tab → select questions manually, or auto-generate by subject/category, count, difficulty mix and marks → *Save paper* → *Publish* (freezes a snapshot).
5. **Student** → register → *Examinations* → read the instructions → *Start*. Answers autosave; the timer auto-submits.
6. Admin → *Results*: scores, leaderboard, analytics, CSV export. Students see results per the chosen visibility rule.

Password reset: there is no e-mail service. In development (`EXPOSE_RESET_TOKEN=true`) the reset token is shown on the *Forgot password* page and logged by the API; otherwise an admin sets a new password for the student.

## Testing

```bash
cd backend
cargo test                                   # 34 unit tests
cargo bench                                  # Criterion: scoring benchmark
MONGODB_URI_TEST=mongodb://localhost:27017 cargo test --test e2e_api -- --nocapture   # full lifecycle against a real MongoDB

cd frontend
npm run typecheck && npm test                # types + Vitest
npm run build
npm run test:e2e                             # Playwright (needs the whole stack running; run `npx playwright install chromium` once)
```

## Project structure

```
evalsuite/
├── backend/            Rust API (src/{api,auth,users,subjects,categories,question_bank,examinations,
│                       attempts,scoring,leaderboard,database,middleware,config,errors}, tests/, benches/)
├── frontend/           Next.js app (app/{(auth),(admin),(student),exam}, components/, hooks/, lib/, types/)
├── docs/               architecture.md, database.md, api.md
├── scripts/            setup-fedora.sh
├── docker-compose.yml
└── README.md
```

See [docs/architecture.md](docs/architecture.md), [docs/database.md](docs/database.md) and [docs/api.md](docs/api.md).

## Requirement coverage

| Area | Requirements | Where |
|---|---|---|
| Authentication & users | FR-01..08 | `backend/src/auth`, `users`; `frontend/app/(auth)`, `admin/students`, `profile` |
| Question bank | FR-09..18 | `backend/src/question_bank`; `frontend/app/(admin)/admin/questions`, `components/question-bank` |
| Paper generation | FR-19..25 | `backend/src/examinations/generator.rs`; `components/examination/paper-builder.tsx` |
| Examination management | FR-26..32 | `backend/src/examinations`; `admin/exams`, `exam-form.tsx` |
| Student examination | FR-33..43 | `backend/src/attempts`; `student/exams`, `components/examination/exam-runner.tsx` |
| Results & analytics | FR-44..51 | `backend/src/scoring`, `leaderboard`, `examinations/analytics.rs`; `student/results`, `analytics`, `admin/exams/[id]/results` |

## Scope notes

* Out of scope by design (per the spec): AI, PDF generation, microservices, Kubernetes, Redis, paid external services.
* Password reset e-mails are not sent (no external service); see above.
* Question types: single-answer MCQ and True/False.
* Sessions and login throttling: the login throttle is in-memory (per API instance); run a single API instance or move it to the database if you scale out.

## Status of verification

Compiled and tested in a sandbox without MongoDB or Docker access: the Rust backend builds warning-free and all 34 unit tests pass; the frontend type-checks, its Vitest suite passes and `next build` succeeds, and the production server redirects unauthenticated users correctly. The MongoDB-backed end-to-end test, the Playwright tests and the Docker images have **not** been executed here — run them on your machine (commands above) and report anything that fails.
