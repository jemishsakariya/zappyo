# Getting Started

How to run Zappyo on your own machine.

> **Last verified: 2026-12-05** (end of Phase 1, step P1-PL-11). Every command in this file was run that
> day, and a fresh clone reached the admin sign-in page by following sections 3 to 7 exactly. Re-check a
> command and change this date whenever you change it.
> **Phase 2 additions (2026-12-14, P2-PL-07):** the services, ports, variables and test commands added in
> Phase 2 were checked against the code and are run by CI; the fresh-clone walk-through has not been
> repeated since 2026-12-05. Repeat it and change the date above when you next set up a clean machine.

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
| Docker with Docker Compose | Recent | Runs PostgreSQL, Valkey (Redis), Garage, ClamAV (port 3310), the Mailpit mail catcher (ports 1025 and 8025) and the local Nginx proxy (port 8080) |
| Git | Recent | Version control |

Nothing else is installed globally. PostgreSQL, Redis, Garage, ClamAV, Mailpit and the proxy run in Docker, so your machine stays clean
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
| `pnpm build` | Builds everything, as CI does. `pnpm check` type-checks with the test settings, so run this too after adding a package or changing a `tsconfig` (a package built for the browser needs `"DOM"` in `lib`) |
| `pnpm lint` | Runs ESLint |
| `pnpm typecheck` | Runs the TypeScript checker |
| `pnpm format` | Formats with Prettier |
| `pnpm test` | Runs unit tests |
| `pnpm test:integration` | Runs integration tests (needs Docker services running) |
| `pnpm test:coverage` | Runs unit and integration tests with coverage for the API, worker and logic packages, and fails below the floors in testing.md section 10 (needs Docker services) |
| `pnpm storage:bootstrap` | Creates the Garage storage role, buckets and access key from `.env`. Safe to run again |
| `pnpm fixtures` | Writes every test fixture (good builds and malicious archives) into the git-ignored `tests/fixtures/generated/`, so you can open them. Tests write the ones they need themselves |
| `pnpm test:e2e` | Runs the end-to-end scenarios (`tests/e2e`) on every browser and phone project. It builds the admin panel and the website and starts them with the API and the worker on test ports (admin 3101, API 4101, worker 4102, website 3102) unless they already run. Docker must be running: each run starts its own proxy container for the game hosts. Scenario 15 (an external game) is skipped unless `E2E_EXTERNAL_GAMES=true`, as in CI. First time: `pnpm --filter @zappyo/e2e exec playwright install --with-deps`. Add `-- --project="Desktop Chromium"` for one browser |
| `pnpm turbo run test:e2e --filter=@zappyo/admin` | Runs the admin panel's own Playwright tests on the same test ports (admin 3101, API 4101, worker 4102). Do not run it at the same time as `pnpm test:e2e` |
| `pnpm turbo run test:e2e --filter=@zappyo/web -- --project="Desktop Chromium" --project="Phone Chromium"` | Runs the website's Playwright tests after building the packages it uses (the website reads `@zappyo/ui` from its `dist/`, decision 0017). It starts the API and a production build of the website (port 3100) unless they already run. First time: `pnpm --filter @zappyo/web exec playwright install chromium` |
| `pnpm docker:smoke` | Builds the four app images and the migrate image, checks each app starts healthy against the Compose services and the migrate image sees every migration (`--skip-build` reuses the last images) |
| `pnpm prod:check` | Builds the five release images, starts `docker-compose.prod.yml` with test settings as project `zappyo-prod-check`, checks it from the outside (ports, networks, headers, refused paths, visitor address, players) and removes it. About 15 minutes; needs Docker and openssl, not the local services (`--skip-build` reuses the images, `--keep` leaves the stack running). [deployment.md](./deployment.md) section 4 |
| `pnpm backup:check` | Starts `docker-compose.prod.yml` with the production-stack check's settings, backs it up to a stand-in off-server store (a Garage container), removes it, restores the backup into a new Compose project and checks the data, a game played from the restored files, its headers and the audit log; then removes everything. About 2 minutes after the images exist (`--reuse-check-images` reuses `pnpm prod:check`'s five and builds only the backup image, `--skip-build` builds nothing, `--keep` leaves the restored stack). [deployment.md](./deployment.md) section 11 |
| `pnpm proxy:cloudflare-ips` | Rewrites the production proxy's list of Cloudflare's addresses from `www.cloudflare.com/ips-v4` and `ips-v6` |
| `pnpm run setup` | Prepares the services after `docker compose up -d --wait`: Prisma client, storage, migrations, seed. Safe to run again |
| `pnpm db:generate` | Regenerates the Prisma client after a schema change (`pnpm db:migrate` also does it) |
| `pnpm db:migrate` | Creates and applies a database migration in development |
| `pnpm db:deploy` | Applies pending migrations without creating new ones (what production and CI run) |
| `pnpm db:seed` | Loads seed data |
| `pnpm db:seed:demo` | Development only: adds 8 demo categories and 40 published demo games with pictures. Start the worker first (it makes the picture variants). On a database where no ad settings were saved yet, it also turns the ads' test mode on and enables the six system ad placements. Safe to run again |
| `pnpm lighthouse` | Measures the homepage, a category page, a game page, search and a blog post with Lighthouse (phone and desktop) against the website at `LIGHTHOUSE_BASE_URL` (default `http://localhost:3000`, a production build, with `pnpm db:seed:demo`). Writes `lighthouse-report/`; fails on LCP over 2.5 s, layout shift over 0.1 or an accessibility score under 0.95 (FE-0033) |
| `pnpm js:budget` | Measures the gzipped JavaScript of six pages of the website at `LIGHTHOUSE_BASE_URL` and fails over the budget of kyp/frontend/performance.md section 5 |
| `pnpm web:bundle-scan` | After `next build` of the website: fails if `apps/web/.next/static` holds a source map, a secret value from the environment, a secret-looking string or server-only code |
| `pnpm kyp:check-links` | Fails if a relative link in a kyp Markdown file leads to no file or folder, or its `#section` to no heading. `kyp/reference/` is left as the owner gave it |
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
| ClamAV (virus scanner, used by the worker) | `localhost:3310` |
| Mailpit (catches every email in development and CI) | SMTP `127.0.0.1:1025`; inbox and API at `http://127.0.0.1:8025` |
| Local game hosts | `http://{gameKey}.games.localhost:8080/{buildId}/…` — served by the local proxy (Nginx, `infrastructure/proxy/`) from Garage, so each game gets its own origin, like production. Previews: `http://preview-{gameKey}.games.localhost:8080/{token}/{buildId}/…` |
| Media files | `http://localhost:8080/media/…` — the same proxy |
| Worker status (health checks) | `http://localhost:4002/health/live` and `/health/ready` |
| Test ports (browser tests only) | Admin 3101, API 4101, worker 4102, website 3100 (website tests) or 3102 (end-to-end) |

The proxy asks the API (`pnpm dev`, port 4000) before it serves a game page or a preview. While the API is
not running, those answer `503`; other game files and media are served anyway. Browsers resolve
`*.localhost` to your own machine by themselves; command-line tools may not, so use
`curl -H 'Host: <game>.games.localhost:8080' http://localhost:8080/…`.

In development, each Next.js app forwards `/api/*` to the API, exactly as the reverse proxy does in
production (the admin panel only while `ADMIN_API_REWRITE=true`, as in `.env.example`). Browser code always
calls `/api/...`.

## 6. Environment variables

- Every variable is listed in `.env.example` with a comment explaining it.
- Copy it to `.env` and adjust if needed. `.env` is never committed.
- Each app validates its variables when it starts. If one is missing or wrong, the app stops and tells you
  which one.
- Variable groups: `DATABASE_*`, `REDIS_*`, `STORAGE_*`, `ENCRYPTION_*`, `SMTP_*`, `EMAIL_*`, `WEB_*`,
  `ADMIN_*`, `API_*`, `WORKER_*`, `LOG_*`, `REVALIDATE_*`, `SEED_*`, `GAME_DOMAIN*`, `CLAMAV_*` (the worker
  will not start without the scanner's address), `GARAGE_*` (local Garage
  administration only) and `DOCKER_BUILD_EXTRA_CA` (the image smoke test only).
- Each step that adds a variable adds it to `.env.example` in the same commit.
- Everything about file storage — endpoint, credentials, bucket names and public base URLs — is set here and
  nowhere else. The full list is in [backend/storage.md](./backend/storage.md).

## 7. The first admin account

`pnpm db:seed` creates one Super Admin from `SEED_ADMIN_EMAIL` in `.env` and prints a one-time link
(`http://localhost:3001/reset-password?token=…`, valid 72 hours). No password is stored anywhere in code.
Open the link to choose a password, then sign in with the email and password. Two-factor is off by default;
turn it on under My account (decision 0019). Running the seed again prints a fresh link until the password is set.

Emails: `.env.example` points `SMTP_*` at Mailpit, so every email the worker sends (`pnpm dev` starts it with
the rest) lands in the inbox at `http://127.0.0.1:8025` and never leaves your machine; tests read the same
inbox through Mailpit's API (`MAILPIT_URL`). With `SMTP_HOST` empty the worker writes each email, with its
link, to its log instead. An older `.env` has `SMTP_HOST` empty: copy the `SMTP_*` and `MAILPIT_URL` lines
from `.env.example`. To send real email, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and
`EMAIL_FROM` in `.env`; never commit the password.

`HASH_KEY` (P8-BE-04) keys the stored IP and voter hashes. An `.env` made before it has none, and the API
refuses to start: copy the `HASH_KEY` line from `.env.example`. Existing local IP and voter hashes then stop
matching new ones, which only matters for local test data.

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
| `docker compose up` stops with "Add API_INTERNAL_SECRET to .env" | Your `.env` is older than the proxy (P2-PL-03). Copy the new variables (`API_INTERNAL_SECRET`, `CLAMAV_HOST`, `CLAMAV_PORT`, `STORAGE_UPLOAD_TEST_ORIGINS`) from `.env.example`, then run `pnpm run setup` again: it writes the quarantine bucket's rule for uploads from the browser |
| The website's browser tests or the end-to-end scenarios 16 and 17 cannot upload a file to storage (a CORS error in the browser) | Your `.env` lacks a test origin. Copy `STORAGE_UPLOAD_TEST_ORIGINS=http://localhost:3101,http://localhost:3100,http://localhost:3102` from `.env.example`, then run `pnpm storage:bootstrap` (or `pnpm run setup`): it rewrites the quarantine bucket's rule |
| The API stops with "BOT_CHECK_SECRET_KEY: is required when BOT_CHECK_MODE is turnstile" | Your `.env` is older than the bot check (P6-PL-03). Copy `BOT_CHECK_MODE`, `BOT_CHECK_SECRET_KEY` and `BOT_CHECK_SITE_KEY` from `.env.example`: locally the API runs the test mode, which never calls Cloudflare ([decision 0029](./decisions/0029-cloudflare-turnstile-for-public-forms.md)) |
| A build upload stays `QUEUED` | The worker is not running. `pnpm dev` starts it with the apps; its status is on port 4002 |
| Game files on port 8080 answer `404` although they are in the bucket | Garage was started before its web endpoint was configured. Run `docker compose restart garage`, then `pnpm storage:bootstrap` (it turns on website access for the games and media buckets) |
| `pnpm run setup` waits a long time for ClamAV | Normal on the first start: clamd loads its signature database (about half a minute, longer on a slow disk). It gives up after three minutes; then look at `docker compose logs clamav` |
| `docker compose up` says "Copy .env.example to .env first" | Run `cp .env.example .env`; Compose reads the Garage secrets from it |
| Garage stops at start with "Address family not supported by protocol" | Your Docker has no IPv6. `infrastructure/garage/garage.toml` already binds IPv4 (`0.0.0.0`); check you did not change it |
| `pnpm docker:smoke` or a Docker build fails with a certificate error | Your network re-signs TLS. Set `DOCKER_BUILD_EXTRA_CA` in `.env` to its certificate file; it is used for downloads only |
| `playwright install firefox webkit` fails to download | Your network blocks Playwright's download host. Run the Chromium projects (`-- --project="Desktop Chromium"`); CI runs every browser |
| A browser test types into a field, but the form does not notice (mostly WebKit) | The page had not hydrated yet. Call `waitForHydration(field)` first ([adminpanel/testing.md](./adminpanel/testing.md) section 2) |
| The phone gallery screenshots fail by about 2% | You run a Chromium that is not Playwright's own (`PLAYWRIGHT_CHROMIUM_PATH`). See [frontend/testing.md](./frontend/testing.md) |
| The bootstrap says the key exists "with a different secret" | `.env` changed after Garage was first prepared. Put the old secret back, or run `docker compose down -v` (deletes all local data) and start again |
