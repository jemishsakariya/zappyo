# Getting Started

How to run Zappyo on your own machine.

> **Status — read this first:** Phase 1 ([plan](./plans/phase-1-foundation.md)) is being built. Verified on
> 2026-12-05: `pnpm install`, `cp .env.example .env`, `docker compose up -d --wait`, `pnpm storage:bootstrap`,
> `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm check`,
> `pnpm format`, `pnpm db:deploy`, `pnpm db:seed` (nothing to seed yet), and `pnpm --filter @zappyo/api dev`
> (API on port 4000, Swagger UI at `/docs`). Not working yet: `pnpm run setup`, `pnpm dev` for all apps and
> `pnpm test:e2e` — they arrive with the other apps in later Phase 1 steps. When Phase 1 is finished this notice is
> replaced with the date every command was last verified (step P1-PL-11).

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
docker compose up -d --wait
```

```bash
pnpm run setup
```

`pnpm run setup` waits for PostgreSQL and Valkey, then generates the Prisma client, creates the Garage
storage role, buckets and access key, applies the database migrations and loads the seed data (permissions,
roles, settings and a first Super Admin; it prints the link to set that admin's password). It is safe to run
again: each step only does what is missing. Type `pnpm run setup`, not `pnpm setup`: `pnpm setup` is a
built-in pnpm command that does something else.

Then start everything with `pnpm dev` and open the sign-in link it printed (section 7).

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
| `pnpm test:coverage` | Runs unit and integration tests with coverage for the API, worker and logic packages, and fails below the floors in testing.md section 10 (needs Docker services) |
| `pnpm storage:bootstrap` | Creates the Garage storage role, buckets and access key from `.env`. Safe to run again |
| `pnpm test:e2e` | Runs the end-to-end scenarios (`tests/e2e`) on every browser and phone project. It starts the API and the admin panel on test ports unless they already run. First time: `pnpm --filter @zappyo/e2e exec playwright install --with-deps`. Add `-- --project="Desktop Chromium"` for one browser |
| `pnpm turbo run test:e2e --filter=@zappyo/web -- --project="Desktop Chromium" --project="Phone Chromium"` | Runs the website's Playwright tests after building the packages it uses (the website reads `@zappyo/ui` from its `dist/`, decision 0017). It starts the API and a production build of the website (port 3100) unless they already run. First time: `pnpm --filter @zappyo/web exec playwright install chromium` |
| `pnpm docker:smoke` | Builds the four app images and checks each starts healthy against the Compose services (`--skip-build` reuses the last images) |
| `pnpm run setup` | Prepares the services after `docker compose up -d --wait`: Prisma client, storage, migrations, seed. Safe to run again |
| `pnpm db:generate` | Regenerates the Prisma client after a schema change (`pnpm db:migrate` also does it) |
| `pnpm db:migrate` | Creates and applies a database migration in development |
| `pnpm db:deploy` | Applies pending migrations without creating new ones (what production and CI run) |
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
| PostgreSQL | `localhost:5432` (databases `zappyo` and `zappyo_test`) |
| Redis (Valkey) | `localhost:6379` |
| Garage (S3 API) | `http://localhost:3900` |
| Garage (admin API, local only) | `http://localhost:3903` |
| Local game hosts | `http://{gameKey}.games.localhost:8080` — served by the local proxy so each game gets its own origin, like production |

In development, each Next.js app forwards `/api/*` to the API, exactly as the reverse proxy does in
production. Browser code always calls `/api/...`.

## 6. Environment variables

- Every variable is listed in `.env.example` with a comment explaining it.
- Copy it to `.env` and adjust if needed. `.env` is never committed.
- Each app validates its variables when it starts. If one is missing or wrong, the app stops and tells you
  which one.
- Variable groups: `DATABASE_*`, `REDIS_*`, `STORAGE_*`, `ENCRYPTION_*`, `SESSION_*`, `SMTP_*`, `WEB_*`,
  `ADMIN_*`, `API_*`, `SEED_*`, `GAME_DOMAIN*`, and `GARAGE_*` (local Garage administration only).
- Each step that adds a variable adds it to `.env.example` in the same commit.
- Everything about file storage — endpoint, credentials, bucket names and public base URLs — is set here and
  nowhere else. The full list is in [backend/storage.md](./backend/storage.md).

## 7. The first admin account

`pnpm db:seed` creates one Super Admin from `SEED_ADMIN_EMAIL` in `.env` and prints a one-time link
(`http://localhost:3001/reset-password?token=…`, valid 72 hours). No password is stored anywhere in code.
Open the link to choose a password, then sign in with the email and password. Two-factor is off by default;
turn it on under My account (decision 0019). Running the seed again prints a fresh link until the password is set. (The API behind
the link is built; the admin panel page arrives with P1-AD-10.)

Emails: with `SMTP_HOST` empty (the default in development), the worker writes each email, with its link, to
its log instead of sending it. Start the worker (`pnpm dev` starts it with the rest) to see invite and reset
links. To send real email, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and
`EMAIL_FROM` in `.env`; never commit the password.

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
| `pnpm setup` prints pnpm's own setup message | Use `pnpm run setup`. `pnpm setup` is a built-in pnpm command |
| `docker compose up` says "Copy .env.example to .env first" | Run `cp .env.example .env`; Compose reads the Garage secrets from it |
| Garage stops at start with "Address family not supported by protocol" | Your Docker has no IPv6. `infrastructure/garage/garage.toml` already binds IPv4 (`0.0.0.0`); check you did not change it |
| The bootstrap says the key exists "with a different secret" | `.env` changed after Garage was first prepared. Put the old secret back, or run `docker compose down -v` (deletes all local data) and start again |
