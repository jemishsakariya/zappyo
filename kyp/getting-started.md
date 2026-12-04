# Getting Started

How to run Zappyo on your own machine.

> **Status — read this first:** the repository currently contains documentation only. The commands below
> describe the setup that **Phase 1** will create ([plan](./plans/phase-1-foundation.md)). They do not work
> yet. When Phase 1 builds the tooling, this file must be checked command by command and this notice
> replaced with the date it was last verified.

## 1. Before you write code

1. Read [README.md](./README.md) — the working rule is: read → plan → code → test → update kyp.
2. Read [project-understanding.md](./project-understanding.md) and [conventions.md](./conventions.md).
3. Read the README of the area you will work in: [frontend](./frontend/README.md),
   [backend](./backend/README.md) or [adminpanel](./adminpanel/README.md).
4. Open the current phase plan in [plans/](./plans/README.md) and find your step.

## 2. What you need installed

| Tool | Version | Why |
|---|---|---|
| Node.js | 24 LTS | Runs every app |
| pnpm | Latest 10.x (through Corepack) | Package manager for the monorepo |
| Docker with Docker Compose | Recent | Runs PostgreSQL, Redis, Garage and ClamAV locally |
| Git | Recent | Version control |

Nothing else is installed globally. PostgreSQL, Redis and Garage run in Docker, so your machine stays clean
and everyone has the same versions.

## 3. First-time setup

```bash
git clone <repository-url> zappyo
```

```bash
cd zappyo
```

```bash
corepack enable
```

```bash
pnpm install
```

```bash
cp .env.example .env
```

```bash
docker compose up -d
```

```bash
pnpm setup
```

`pnpm setup` is a one-time script that will: create the Garage buckets and access key, run the database
migrations, and load seed data (permissions, roles, a first Super Admin, sample categories).

## 4. Daily commands

| Command | What it does |
|---|---|
| `pnpm dev` | Starts web, admin, API and worker together with live reload |
| `pnpm dev --filter @zappyo/web` | Starts one app only (works for any package name) |
| `pnpm build` | Builds everything |
| `pnpm lint` | Runs ESLint |
| `pnpm typecheck` | Runs the TypeScript checker |
| `pnpm format` | Formats with Prettier |
| `pnpm test` | Runs unit tests |
| `pnpm test:integration` | Runs integration tests (needs Docker services running) |
| `pnpm test:e2e` | Runs Playwright end-to-end tests |
| `pnpm db:migrate` | Creates and applies a database migration in development |
| `pnpm db:seed` | Loads seed data |
| `pnpm db:studio` | Opens Prisma Studio to look at the database |
| `pnpm check` | Lint + type-check + unit tests — run this before every commit |

## 5. Where things run locally

| Service | Address |
|---|---|
| Public website | `http://localhost:3000` |
| Admin panel | `http://localhost:3001` |
| API | `http://localhost:4000` |
| API docs (Swagger UI) | `http://localhost:4000/docs` |
| PostgreSQL | `localhost:5432` |
| Redis | `localhost:6379` |
| Garage (S3 API) | `http://localhost:3900` |
| Local game hosts | `http://{gameKey}.games.localhost:8080` — served by the local proxy so each game gets its own origin, like production |

In development, each Next.js app forwards `/api/*` to the API, exactly as the reverse proxy does in
production. Browser code always calls `/api/...`.

## 6. Environment variables

- Every variable is listed in `.env.example` with a comment explaining it.
- Copy it to `.env` and adjust if needed. `.env` is never committed.
- Each app validates its variables when it starts. If one is missing or wrong, the app stops and tells you
  which one.
- Variable groups: `DATABASE_*`, `REDIS_*`, `STORAGE_*`, `SESSION_*`, `SMTP_*`, `WEB_*`, `ADMIN_*`, `API_*`,
  `GAME_DOMAIN*`.
- Everything about file storage — endpoint, credentials, bucket names and public base URLs — is set here and
  nowhere else. The full list is in [backend/storage.md](./backend/storage.md).

## 7. The first admin account

The seed script creates one Super Admin from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env`. On first
login you are asked to set up two-factor authentication with an authenticator app.

## 8. Doing a piece of work

1. Find or add the step in the phase plan. Note its id, for example `P2-BE-07`.
2. Create a branch: `feature/<short-name>`.
3. Write the code and the tests the step lists.
4. Run `pnpm check`, and the integration or end-to-end tests if the step lists them.
5. Tick the step in the plan and update any `kyp` docs your change affects.
6. Commit code, tests and docs together: `feat(api): add build rollback endpoint (P2-BE-07)`.
7. Open a pull request that links the plan step and says how it was tested.

## 9. Common problems

Add an entry here whenever you lose time on a setup problem, so the next person does not.

| Problem | Fix |
|---|---|
| _None recorded yet_ | |
