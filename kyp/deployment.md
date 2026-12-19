# Deployment

How Zappyo runs in production and how changes reach it.

> **Status:** target design. Infrastructure files are created in Phase 1 (local development) and Phase 8
> (production). The main domain is `zappyo.games`. The hosting provider and server size are **not decided**:
> the owner will choose after the platform is built (2026-12-04), so nothing in this file may depend on one
> provider. Every host is one label under `zappyo.games`, games included (`{gameKey}.zappyo.games`), so
> Cloudflare's free certificate covers them all ([decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md)).

## 1. Launch setup

Per the tech stack sheet: **one VPS, Docker Compose, Cloudflare in front**
([decision 0010](./decisions/0010-single-server-docker-compose-at-launch.md)).

```text
Internet ──► Cloudflare (DNS, CDN, firewall, TLS)
                  │
                  ▼
        ┌──────────────── one VPS ────────────────┐
        │  reverse proxy (Nginx)                  │
        │     ├─ web       (Next.js)              │
        │     ├─ admin     (Next.js)              │
        │     ├─ api       (Fastify)              │
        │     └─ game + asset hosts ─► Garage     │
        │  worker (BullMQ) + ClamAV               │
        │  PostgreSQL · Redis · Garage            │
        │  disk / block storage for game files    │
        └─────────────────────────────────────────┘
```

- Provider: DigitalOcean (Bangalore) or Hetzner — owner's choice.
- Only ports 80 and 443 are open to the internet, and only to Cloudflare's addresses. SSH is key-only.
- PostgreSQL, Redis and Garage listen on the private Docker network only.
- Game files need the most disk. Use attached block storage for the Garage data so it can grow.

## 2. Environments

| Environment | Purpose | Where |
|---|---|---|
| Local | Development on your machine | Docker Compose, see [getting-started.md](./getting-started.md) |
| CI | Automated checks on every pull request | GitHub Actions |
| Production-stack check | The production Compose file and proxy, checked from the outside before and between deploys | Any machine with Docker: `pnpm prod:check`, and the CI job "Production stack check" |
| Staging | A production-like copy for final checks and for testing with real ad test modes | A second Compose project on the production server (decision 0031 section 1) |
| Production | The live site | The VPS |

Every environment uses the same Docker images. Only environment variables differ.

**As built (P8-PL-04, 2026-12-17).** Production and staging both run `docker-compose.prod.yml`, each as its
own Compose project with its own environment file, kept outside the repository in `/etc/zappyo/`, owned by
root and readable by the deploy user's group only (`root:zappyo 640`, set by the setup script; template:
`infrastructure/production/production.env.example`). On the server they are started through the deploy
script, which passes the image tag (section 8); by hand the commands are:

```bash
docker compose -p zappyo         -f docker-compose.prod.yml --env-file /etc/zappyo/production.env up -d --wait
docker compose -p zappyo-staging -f docker-compose.prod.yml --env-file /etc/zappyo/staging.env    up -d --wait
```

The project name keeps their containers, volumes and networks apart. In the staging file, besides its own
value for **every** secret: the same `ZAPPYO_DOMAIN=zappyo.games`, with `ZAPPYO_SITE_HOST=staging.zappyo.games`,
`ZAPPYO_HOST_PREFIX=staging-` and `GAME_KEY_PREFIX=s` (hosts `staging.zappyo.games`, `staging-www.`,
`staging-admin.`, `staging-assets.`, `staging-uploads.zappyo.games`, games `s….zappyo.games` and
`preview-s….zappyo.games`: every one a single label under the domain, decision 0039), its own copy of the
certificate (`ZAPPYO_TLS_DIR`), its own ports (`ZAPPYO_HTTP_PORT=8080`, `ZAPPYO_HTTPS_PORT=8443`; a Cloudflare Origin
Rule sends the staging hosts to 8443), its own edge network (`ZAPPYO_EDGE_SUBNET=172.31.0.0/24`,
`ZAPPYO_PROXY_ADDRESS=172.31.0.10`), smaller memory limits and `WEB_ALLOW_INDEXING=false`.

`pnpm prod:check` ([BE-0037](./backend/decisions/BE-0037-the-production-stack-is-checked-from-the-outside-before-a-server-exists.md))
starts the same file on the machine it runs on, with production settings except the test domain
`zappyo.test`, a test certificate, random secrets and a mail catcher, and checks it from the outside (section
4). It is what can be checked before a server exists; it does not replace the staging run.

## 3. Containers

| Container | Image | Notes |
|---|---|---|
| `proxy` | Nginx | Routes hosts, sets game headers, terminates origin TLS |
| `web` | Built from `infrastructure/docker/web.Dockerfile` | Next.js standalone output |
| `admin` | Built from `infrastructure/docker/admin.Dockerfile` | Next.js standalone output |
| `api` | Built from `infrastructure/docker/api.Dockerfile` | Fastify |
| `worker` | Built from `infrastructure/docker/worker.Dockerfile` | BullMQ; needs temp disk space for extraction: each build being processed uses up to its extracted size in `WORKER_TEMP_DIR` (default: the system temp folder) |
| `migrate` | Built from `infrastructure/docker/migrate.Dockerfile` | One-off: prepares storage, applies migrations, creates or resets the app role `zappyo_app`, loads the reference data, then exits ([BE-0036](./backend/decisions/BE-0036-the-migrate-image-prepares-storage-and-the-database.md), [BE-0044](./backend/decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md)) |
| `backup` | Built from `infrastructure/docker/backup.Dockerfile` (on `postgres:18-alpine`, with age and rclone) | One-off, Compose profile `backup`, never started by `up`: the daily backup (host systemd timer) and the dump before each deploy (section 11, [decision 0033](./decisions/0033-backups-from-one-container.md)). Networks `data` and `offsite` (its only way out) |
| `postgres` | Official PostgreSQL 18 (`postgres:18-alpine`) | Data on a named volume |
| `redis` | Valkey 9.2 | `REDIS_PASSWORD`, `appendonly yes`, `appendfsync everysec`, `maxmemory-policy noeviction` (queues must never lose a job) |
| `garage` | Official Garage | Data on block storage (`GARAGE_DATA`) |
| `clamav` | Official ClamAV | Virus definitions update automatically. Its size limits (`CLAMD_CONF_StreamMaxLength`, `MaxScanSize`, `MaxFileSize`, `MaxFiles`, and `AlertExceedsMax yes`) are set above the upload limits, as in `docker-compose.yml` |

Images are multi-stage builds, run as a non-root user, and contain only what the app needs to run.

**As built (P1-PL-07, 2026-12-05).** Every image starts from `node:24-alpine` (named by tag and digest since
P8-PL-14, [decision 0037](./decisions/0037-dependency-update-pull-requests.md); the backup image from
`golang` and `postgres` the same way) and is built from the
repository root (`docker build -f infrastructure/docker/<app>.Dockerfile .`):

| Image | Runtime contents | Port | Health check |
|---|---|---|---|
| `web` | Next.js standalone server, `.next/static`, `public` | 3000 | `/internal/health` |
| `admin` | Next.js standalone server, `.next/static`, `public` | 3001 | `/internal/health` |
| `api` | `dist/` and production dependencies (`pnpm deploy --prod`) | 4000 | `/health/live` (Docker); `/health/ready` for traffic |
| `worker` | `dist/` and production dependencies | 4002 (status only) | `/health/live` (Docker); `/health/ready` |

- Each runs as `node` (uid 1000). Nothing environment-specific is built in: the same image runs locally,
  on staging and in production. Next.js fixes `headers()` and `rewrites()` at build time, so anything that
  depends on the environment (the admin panel's `Strict-Transport-Security`) is set per request in
  `proxy.ts` instead.
- `pnpm docker:smoke` builds the four images and starts them against the Compose services with the local
  `.env` (with `NODE_ENV=development`, because production settings need HTTPS origins and a mail server).
  It checks each one becomes healthy, answers its readiness path and does not run as root.
- Behind a network that re-signs TLS, set `DOCKER_BUILD_EXTRA_CA` to its certificate for the smoke script,
  or pass `--secret id=extra_ca,src=<file>` to `docker build`. The certificate is used for downloads only
  and is not stored in the image.
- The API and worker images no longer carry the Prisma CLI: after `pnpm deploy`,
  `scripts/src/docker/prune-node-modules.ts` removes what only `prisma` and `typescript` reach (about 470 and
  456 MB, from 777 and 756). No runtime image carries npm, npx, Corepack or Yarn either (P8-BE-05).
- `pnpm docker:smoke` also builds the `migrate` image and runs its `status` command against the local
  database on a read-only file system.

**The production stack (P8-PL-04, 2026-12-17).** `docker-compose.prod.yml`:

| Rule | How |
|---|---|
| Order | `migrate` waits for PostgreSQL and Garage to be healthy; the API and worker wait for `migrate` to finish with exit code 0 (`service_completed_successfully`); web, admin and the proxy wait for health |
| Networks | `edge` (proxy, web, admin, api, worker; a fixed subnet so the proxy's address is known) and `data` (`internal: true`, no way out: PostgreSQL, Valkey, Garage, ClamAV, and the API, worker and migrate). ClamAV also joins `updates` to fetch signatures. Only the proxy publishes ports: 80 and 443 (`ZAPPYO_HTTP_PORT`, `ZAPPYO_HTTPS_PORT`) |
| Privileges | Every container: `no-new-privileges`, restart `unless-stopped` (migrate: never), log rotation (20 MB × 5). The apps and the migrate step drop every capability; the proxy keeps only what its master process needs to switch user |
| File systems | Read-only for every container except ClamAV (its entrypoint rewrites its configuration). Writable places are tmpfs (`/tmp`, Next.js's `.next/cache`, nginx's cache and run folders, PostgreSQL's socket) or volumes (the data, and the worker's `WORKER_TEMP_DIR` on the `worker-temp` volume, which can grow to the extracted size of the builds being processed) |
| Limits | CPU and memory per container; memory can be set in the environment file (`ZAPPYO_*_MEMORY`). The worker gets `stop_grace_period: 75s` so running jobs finish |
| Health | Every long-running container has a health check (section 9) |
| Images | `${ZAPPYO_IMAGE_REPOSITORY}/<app>:${ZAPPYO_IMAGE_TAG}`; the image a deploy runs is the tag in the environment file |

Each service receives only the variables it reads. `GARAGE_ADMIN_TOKEN` goes to Garage and `migrate`, never
to an app; each app has its own storage key (`STORAGE_API_*`, `STORAGE_WORKER_*`). The API and the worker
connect to PostgreSQL as `zappyo_app` (`POSTGRES_APP_PASSWORD`), which reads and writes rows but cannot
change the schema; the owner `zappyo` (`POSTGRES_PASSWORD`) is used only by PostgreSQL itself, `migrate` and
`backup` ([BE-0044](./backend/decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md)). A unit test
(`scripts/src/prod-check/database-users.test.ts`) keeps the Compose file so.

**Image scan (P8-BE-05).** The CI job "Image scan (Trivy)" builds the five images and fails on any HIGH or
CRITICAL finding not listed in `.trivyignore` with its reason. To scan locally:

```bash
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD/.trivyignore:/work/.trivyignore:ro" \
  aquasec/trivy:0.77.0 image --scanners vuln --severity HIGH,CRITICAL --ignorefile /work/.trivyignore \
  zappyo-api:smoke
```

On 2026-12-17 the only findings were in the npm that ships with the Node image (its `tar`); the runtime
images no longer carry npm, and `.trivyignore` lists nothing.

On 2026-12-18 the scan found busybox CVE-2026-124747 (HIGH) in the newest pinned `node:24-alpine`, already
fixed in Alpine but not yet in a Node image. Each runtime stage now runs `apk upgrade --no-cache` first, so
Alpine's published fixes do not wait for a new base image ([decision 0037](./decisions/0037-dependency-update-pull-requests.md),
note). Building an image therefore needs Alpine's package mirror, `cdn.alpinelinux.org`.

## 4. The reverse proxy

The proxy does five jobs:

1. **Routes by host:** main site → `web`; admin host → `admin`; `/api/*` on either → `api`; assets host and
   game hosts → Garage. An upload host passes signed multipart uploads from browsers, and a reviewer's signed download of a clean submission file, to Garage's S3 API
   ([AD-0005](./adminpanel/decisions/AD-0005-uploads-go-from-browser-to-storage.md); its address is
   `STORAGE_PUBLIC_ENDPOINT`, `https://uploads.zappyo.games`); the quarantine bucket's CORS rule allows only
   the admin and main site origins.
2. **Serves game files correctly** — this is the part Unity WebGL depends on:

   | File | `Content-Type` | `Content-Encoding` |
   |---|---|---|
   | `*.wasm` | `application/wasm` | — |
   | `*.wasm.br`, `*.wasm.unityweb` (Brotli) | `application/wasm` | `br` |
   | `*.wasm.gz` | `application/wasm` | `gzip` |
   | `*.js.br` / `*.js.gz` | `text/javascript` | `br` / `gzip` |
   | `*.data.br` / `*.data.gz` | `application/octet-stream` | `br` / `gzip` |
   | `*.data`, `*.unityweb` (uncompressed) | `application/octet-stream` | — |

   Pre-compressed files are **never compressed again** by the proxy or by Cloudflare. Correct
   `application/wasm` is what allows WebAssembly streaming.
3. **Adds security headers** per host type, as listed in [security.md](./security.md).
4. **Guards game and preview hosts:** a request to a `preview-…` host is allowed only if the API confirms
   its signed token (`/internal/preview-check`). For HTML documents on a game host, the proxy asks the API
   (`/internal/game-origin-check`) whether the game is still allowed to run and which per-game headers to
   send; this is what makes the emergency disable switch immediate.
5. **Blocks internal paths:** any request from the internet to `/internal/*` on any host is refused. Those
   paths are for calls between our own containers only. The API also refuses them without
   `X-Internal-Secret`. `API_INTERNAL_SECRET` is set on the API, the proxy and the worker, with the same
   value: a random string of at least 32 characters (`openssl rand -hex 32`), different in every
   environment. Change it on all three together. The worker also needs `API_INTERNAL_URL`, the API's
   address on the private network, for the scheduled publish
   ([BE-0010](./backend/decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)), and
   `WEB_INTERNAL_URL`, the website's address on the private network, with `REVALIDATE_SECRET` (the same value
   as on the website) to refresh the website's cache ([backend/caching.md](./backend/caching.md) section 7).
   `API_WEBSITE_SECRET` is set on the API and the website with the same value (a random string of at least
   32 characters, required by the API in production): the website's server sends it so the API does not
   count every page render against the website's one address
   ([BE-0025](./backend/decisions/BE-0025-website-server-requests-are-not-rate-limited-per-ip.md)).

The proxy is Nginx ([decision 0014](./decisions/0014-nginx-as-the-reverse-proxy.md)). The header table above
is covered by an automated test (`infrastructure/proxy/test/game-headers.integration.test.ts`, P2-PL-04,
which can also run against staging and production). The local configuration in `infrastructure/proxy/` already does points 2
to 5 for game hosts, preview hosts and media, reading files through Garage's web endpoint
([decision 0021](./decisions/0021-proxy-reads-files-through-the-garage-web-endpoint.md)); P8-PL-04 builds the
production configuration from it.

**The production proxy (P8-PL-04, 2026-12-17)** is `infrastructure/proxy/production/`, mounted by
`docker-compose.prod.yml` into the same `nginx:1.30-alpine` image as the local one:

| Host | Goes to | Notes |
|---|---|---|
| `zappyo.games` (`ZAPPYO_SITE_HOST`) | `web:3000`; `/api/*` → `api:4000` without the `/api` prefix | `www.` redirects here (308) |
| `admin.zappyo.games` | `admin:3001`; `/api/*` → `api:4000` | |
| `assets.zappyo.games` | Garage's web endpoint, media bucket, `/media/<key>` only | Never an `original.*` file; `Content-Security-Policy: default-src 'none'; …; sandbox` so a file opened alone runs nothing |
| `uploads.zappyo.games` | Garage's S3 API, quarantine bucket, `PUT` and `OPTIONS`, and `GET`/`HEAD` only with a signature ([decision 0036](./decisions/0036-release-stack-gallery-and-signed-downloads.md)) | Garage checks the signature (the Host header is passed unchanged) and its CORS rule; parts up to 65 MB; nothing is read without a signed link, nothing can be listed, nothing is cached |
| `{key}.zappyo.games`, `preview-{key}.zappyo.games` (the key starts with `GAME_KEY_PREFIX`: `g`, staging `s`) | Garage's web endpoint, games bucket | The local rules, from the shared include templates (`infrastructure/proxy/templates/game-host.inc.template`, `preview-host.inc.template`, `game-maps.inc.template`, `media-locations.inc.template`). The named hosts above are exact server names, which nginx always picks before the game pattern; a name two labels deep (`x.play.zappyo.games`) matches nothing and its handshake is refused |

- **TLS.** Port 8443 (published as 443) serves every host with the Cloudflare origin certificate in
  `ZAPPYO_TLS_DIR` (`origin.pem`, and `origin.key` owned by root with mode 600), TLS 1.2 and 1.3, HTTP/2.
  One certificate for `zappyo.games` and `*.zappyo.games` covers every host, staging's too (decision 0039).
  Any other name gets no certificate (`ssl_reject_handshake`), and a request whose Host header names another
  host than the one it connected for is refused (`421`). Port 8080 (published as 80) only redirects known
  hosts to HTTPS and closes the connection for the rest.
- **Refused paths.** On every host: `/internal/…`, `/health/…`, `/docs`, and the same under `/api/`
  (`snippets/refused-paths.conf`, a case-insensitive match on the decoded path, so `%69nternal` or `//internal`
  do not get round it).
- **Security headers.** The proxy adds `Strict-Transport-Security: max-age=31536000; includeSubDomains` on
  every host and removes the apps' own copy; the website, the admin panel and the API set the rest
  themselves; the game hosts get theirs from the shared rules.
- **The visitor's address.** Nginx takes it from `CF-Connecting-IP` only when the request comes from
  Cloudflare's published ranges (`production/cloudflare-ips.conf`; refresh it with
  `pnpm proxy:cloudflare-ips`, commit, and reload the proxy). It replaces `X-Forwarded-For` with that one
  address, and the API believes `X-Forwarded-For` only from the proxy's fixed address
  (`API_TRUSTED_PROXIES=${ZAPPYO_PROXY_ADDRESS}`). The list in the repository was written by hand from
  Cloudflare's documentation on 2026-12-17, because the machine that wrote it could not reach
  `www.cloudflare.com`: refresh it before launch.
- **Logs** hold the host, method, path (no query string; none at all on preview hosts, whose path holds
  the token), status, size, time and request id: never an IP address. The error log is at level `error`.
- **Containers are found by name on every request** (`resolve`, Docker's name server), so recreating an app
  needs no proxy restart.

**Checked before a server exists (`pnpm prod:check`, BE-0037).** The check starts the production stack on
the machine it runs on and checks, from the outside: the stack's rules (only the proxy publishes ports,
read-only file systems, no-new-privileges, no app as root, `migrate` exited 0, the data network internal);
that PostgreSQL, Valkey, Garage and ClamAV cannot be reached from the website's network or another
network, and that the API serves no `/docs` in production; plain HTTP; the header test of every game file
(`game-headers.integration.test.ts` with `GAME_HEADERS_TEST_BASE_URL` and `GAME_HEADERS_TEST_CONNECT_TO`);
the outside-access checks (`tests/outside-access`: refused paths on every host, Swagger UI, quarantine, a
build that is not live, the security headers of each host type, an admin route with a player session,
CSRF, another player's account, the session cookie's `__Host-` form, and the game isolation checks of
decision 0039: the certificate on game and preview hosts, deeper names refused, no website, admin or API
path on a game host, one game's files not served on another's host, no CORS and no login from a game
origin); and that the visitor's address is believed from Cloudflare's ranges only. Its test certificate
names only `zappyo.test` and `*.zappyo.test`, like Cloudflare's free certificate, so every request it makes
proves the one-level wildcard covers that host. On staging, run the same checks against the real hosts
(the deploy workflow does, without players):

```bash
OUTSIDE_ACCESS_DOMAIN=zappyo.games OUTSIDE_ACCESS_SITE_HOST=staging.zappyo.games \
  OUTSIDE_ACCESS_HOST_PREFIX=staging- OUTSIDE_ACCESS_GAME_KEY_PREFIX=s \
  OUTSIDE_ACCESS_PLAYERS='a@…:…,b@…:…' pnpm --filter @zappyo/outside-access check:outside
```

## 5. Cloudflare

| Setting | Value |
|---|---|
| Plan | Free ([decision 0038](./decisions/0038-owner-launch-answers.md) point 3) |
| DNS | Every host proxied (orange cloud): `zappyo.games`, `www`, `admin`, `assets`, `uploads`, `staging`, `staging-www`, `staging-admin`, `staging-assets`, `staging-uploads`, and one wildcard record `*.zappyo.games` for the game and preview hosts. Proxied wildcard records work on every plan |
| Edge certificate | Cloudflare's free **Universal SSL** certificate, which covers `zappyo.games` and `*.zappyo.games`: every host, because every host is one label deep ([decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md)). No Advanced Certificate Manager |
| TLS to the server | Full (strict), with one Cloudflare Origin CA certificate for `zappyo.games` and `*.zappyo.games` on the server (production and staging each keep a copy). Always Use HTTPS on; minimum TLS 1.2 |
| Staging routing | One Origin Rule: when `starts_with(http.host, "s") or starts_with(http.host, "preview-s")`, destination port 8443. **No production host name may start with `s`** (a unit test checks the proxy template) |
| Game hosts caching | Cache everything; long edge and browser lifetimes; build URLs are immutable. Rules match game hosts by their first letter: `starts_with(http.host, "g")` |
| Assets host caching | Cache everything, long lifetime |
| Main site | Respect the cache headers the site sends; never cache `/api/*` or anything with a session cookie |
| Admin host | No caching. Optionally behind Cloudflare Access |
| Preview hosts | Bypass cache |
| Compression | Left on for HTML, CSS and JS; **off for the game hosts' pre-compressed files** |
| Firewall | Bot protection on; rate limiting on forms and login; Turnstile for public forms |
| Emergency purge | The worker's `disable-game-origin` job purges the disabled game's host from the edge (purge by hostname, every plan; `apps/worker/src/common/edge-cache.ts`, P8-PL-05). It needs `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_PURGE_TOKEN`, an API token limited to "Zone → Cache Purge" on the zone; both empty, the job logs that no CDN is configured and the HTML expires after 60 seconds. A refused purge (bad token) fails the job at once with Cloudflare's error code; a timeout or `5xx` is retried |

**Written down to be recreated (P8-PL-05, 2026-12-17):** every dashboard setting, rule expression and the
purge token's permissions are in [`infrastructure/cloudflare/README.md`](../infrastructure/cloudflare/README.md),
with the checks to run once they are set. Nothing is set yet: it waits for the owner's Cloudflare account
(Blocked).

## 6. Configuration and secrets

- All configuration is environment variables, validated at startup.
- Production secrets live in `/etc/zappyo/production.env` (staging: `staging.env`) on the server, `root:zappyo
  640`. They are never in Git and never in images.
- GitHub Actions gets deploy credentials from encrypted repository secrets: `DEPLOY_SSH_HOST`,
  `DEPLOY_SSH_USER`, `DEPLOY_SSH_PRIVATE_KEY`, `DEPLOY_SSH_KNOWN_HOSTS` (optional variable `DEPLOY_SSH_PORT`).
  The registry needs none: the workflow's own token pushes the images, and lends the server a short-lived
  pull for each deploy.
- Rotate a secret by changing the variable and redeploying; `ENCRYPTION_KEY` also needs its stored values
  re-encrypted. The steps for each secret are the runbook "Rotate a secret" in [runbooks.md](./runbooks.md)
  (P8-BE-04). On the server the re-encryption script is in the API image:
  `docker compose -f docker-compose.prod.yml --env-file <env file> run --rm --no-deps api node dist/reencrypt-secrets.js`.
  `HASH_KEY` is never rotated, and production refuses one equal to an `ENCRYPTION_KEY`.
- Two database passwords: `POSTGRES_PASSWORD` (the owner) and `POSTGRES_APP_PASSWORD` (the app role of the
  API and the worker), both random, never equal; the migrate step sets the app role's password on every
  deploy. Development keeps the one owner user (`.env`).
- Database connections: each API and worker process keeps a pool of `DATABASE_POOL_MAX` (default 10). One API
  and one worker use 20 of PostgreSQL's default 100 (`max_connections`); keep the total under 80 when adding
  replicas ([backend security](./backend/security.md) section 15, P8-BE-07).

## 7. CI/CD pipeline

```text
Pull request ─► lint ─► type-check ─► unit tests ─► integration tests ─► build ─► e2e smoke
Merge to main ─► all of the above ─► build images ─► push to registry ─► deploy to staging ─► smoke set
Nightly ─► every e2e suite on every browser against the release images in the production stack
Release tag ─► deploy the tested images to production ─► health checks ─► done (or automatic rollback)
```

- Images are tagged with the Git commit, so any version can be redeployed exactly.
- Production gets the **same images** that passed on staging. Nothing is rebuilt for production.
- Database migrations run as a separate step before the new app containers start.

**As built (P8-PL-06, 2026-12-17, [decision 0032](./decisions/0032-deploy-and-rollback-on-one-server.md)).**
`.github/workflows/deploy.yml`:

| Trigger | Jobs |
|---|---|
| CI passed on a push to `main` (`workflow_run`) | Build `web`, `admin`, `api`, `worker` (with `SENTRY_RELEASE=<commit>`) and `migrate`; push each to `ghcr.io/<owner>/zappyo/<image>:<commit>`; deploy to staging; run the outside checks (`tests/outside-access`) and the read-only smoke set (`pnpm test:smoke`, P8-PL-11) against the staging hosts |
| A tag `v*` | Check the commit is on `main` and its five images exist; deploy them to production |
| By hand (Run workflow) | The same, for a chosen environment and commit (also how to go back more than one release) |

The deploy itself is the composite action `.github/actions/deploy`: it copies the commit's release files
(`infrastructure/production/release-files.txt`) to `/opt/zappyo/releases/<commit>/` over SSH with a pinned
host key, logs the server in to GHCR with the job's token, and runs that release's
`infrastructure/production/deploy.sh` (section 8). One deploy runs on the server at a time (concurrency group
`deploy-server`). Images are built and pushed only once the repository variable `DEPLOY_PUBLISH_IMAGES` is
`true`, and the deploy jobs run only once the four `DEPLOY_SSH_*` secrets exist; until then they are skipped,
not failed.

Staging refuses the test switches the full end-to-end suite needs, so it gets the read-only smoke set
(`tests/e2e/smoke/`: the API, the closed internal routes, the sitemap, the homepage, a category, the search
and a game's player; it changes nothing) after each deploy, and the 23 scenarios run every night in CI on
the release images in the production stack with test settings (`pnpm release-stack`,
`infrastructure/production/check/compose.e2e.yml`, never used on a server; decision 0031 section 3, [decision
0034](./decisions/0034-scenarios-on-the-release-images.md), P8-PL-11, [testing.md](./testing.md) section 6).
The shell scripts are checked by ShellCheck in CI's "Checks" job.

## 8. Deploying safely

1. Take a database backup.
2. Run migrations. Migrations must be **backward compatible**: the old code keeps working after the
   migration runs. Removing a column is done in a later release than the one that stops using it.
3. Start new containers; wait for their readiness checks.
4. Switch traffic; stop old containers after they finish in-flight requests (graceful shutdown).
5. Watch logs and health checks for a few minutes.

**Rollback:** redeploy the previous image tag. Because migrations are backward compatible, the previous code
runs against the new schema. Game content rollback is separate and instant — activate the earlier build in
the admin panel.

**As built (P8-PL-06, 2026-12-17).** `infrastructure/production/deploy.sh deploy <production|staging> <commit>`
pulls the five images and checks they exist, runs `ZAPPYO_DEPLOY_PRE_DEPLOY` (step 1, the backup: `backup database`
of section 11, set in `/etc/zappyo/deploy.env`, which the script reads on every run; the command gets
`ZAPPYO_HOOK_PROJECT`, `_ENV_FILE`, `_RELEASE_DIR` and `_TAG` of the release being deployed), runs `migrate` (step 2), runs `docker compose up --detach --wait --remove-orphans` (step 3; Compose
replaces each changed container, so step 4 is a restart of a few seconds, not a switch), and then asks every
app's readiness route from inside its container (`api` and `worker` `/health/ready`, `web` and `admin`
`/internal/health`, the proxy's own health listener). If the start or a readiness check fails, it shows
`docker compose ps` and the last log lines and starts the previous release again from its own folder, with
its own Compose file; if the migration fails, nothing else is touched (Prisma does not run a migration file
in one transaction, so the statements before the failing one stay applied: [runbooks.md](./runbooks.md),
"A migration failed"). The state file
`/var/lib/zappyo/deploy/<project>.state` names the current and previous release; `deploy.sh rollback`
swaps them. Images of other releases are removed after a good deploy. Exit `0` deployed, `1` not deployed
(the previous release runs), `2` the rollback failed too. Steps for people: [runbooks.md](./runbooks.md)
"Deploy a release" and "Roll back a release".

## 9. Health checks

| Endpoint | Answers |
|---|---|
| `/health/live` | "The process is running." Used to restart a stuck container |
| `/health/ready` | "I can reach PostgreSQL, Redis and storage." Used before sending traffic |

The worker reports the same through a small status server (`apps/worker/src/common/status-server.ts`, on
`WORKER_STATUS_PORT`, default 4002; it binds to `127.0.0.1` unless `WORKER_STATUS_HOST` says otherwise, and
the image sets `0.0.0.0`) and, later, through queue metrics. Its `/health/ready` checks PostgreSQL, Redis,
storage and ClamAV (`PING`): builds are never processed without a malware scan.
The web and admin containers answer `GET /internal/health` (the process is up).

**In `docker-compose.prod.yml` (P8-PL-04):** every long-running container has a Docker health check: the
images' own for web, admin, api (`/health/live`) and worker; `pg_isready` for PostgreSQL; `valkey-cli ping`
(with the password) for Valkey; `garage status`; ClamAV's own `PING`; and for the proxy a listener on
`127.0.0.1:8081` (`/__zappyo/health`), which is not published. `migrate` has no health check: Compose waits
for it to exit with code 0. `docker compose ... up -d --wait` returns once all of them are healthy. None of
these paths can be reached from the internet: the proxy refuses `/internal/*` and `/health/*` on every host.

## 10. Logging and monitoring

- **Logs:** structured JSON logs from Pino, written to container output and kept with rotation. Every line
  carries the request id or job id. No line may hold a secret, an email address or a client IP address;
  `pnpm logs:scan <file>…` checks a log for them ([backend security](./backend/security.md) section 14).
- **Errors: hosted Sentry, errors only** ([decision 0031](./decisions/0031-phase-8-production-rules.md)
  section 5, [BE-0040](./backend/decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)). All four
  apps report through `@zappyo/monitoring`, whose scrubber removes cookies, `authorization` and every header
  not on a short list, query strings, request bodies, email and IP addresses and every key the logger
  redacts. No tracing, no replay. What reports: the API's `5xx` answers (with the request id), the worker's
  jobs that fail for good (job id, job name, queue), the two Next.js servers' request errors, the error
  boundaries, the website's API contract errors, and the browsers (the website's only after analytics
  consent, [FE-0032](./frontend/decisions/FE-0032-browser-error-tracking-after-consent-and-csp-reports.md)).
- **Settings**, in every app's environment: `SENTRY_DSN` (none: nothing is sent, the default for local runs
  and tests), `SENTRY_ENVIRONMENT` (`production` or `staging`; default the app's `NODE_ENV`) and
  `SENTRY_RELEASE`, the image's commit, baked in at build time with
  `docker build --build-arg SENTRY_RELEASE=<commit>`; leave it out of the server's environment file, where
  even an empty value would replace the image's.
  Browser source maps are never served (`productionBrowserSourceMaps: false`); uploading them to Sentry from
  CI waits for the Sentry project (Blocked).
- **Alerts:** the worker's `check-operations-health` job runs every 5 minutes on the `maintenance` queue
  ([BE-0041](./backend/decisions/BE-0041-operations-health-check-and-csp-reports.md)) and sends one Sentry
  event with a fixed name for each problem it finds; Sentry's alert rules on those names send the message.

  | Event | Problem (default threshold, variable) |
  |---|---|
  | `operations.queue-backlog` | over 500 waiting jobs in a queue (`OPERATIONS_QUEUE_WAITING_MAX`) |
  | `operations.queue-stalled` | a job waiting over 15 minutes (`OPERATIONS_OLDEST_WAITING_MINUTES`) |
  | `operations.failed-jobs` | 5 jobs failed for good in a queue in the last hour (`OPERATIONS_FAILED_JOBS_PER_HOUR`) |
  | `operations.failed-builds` | 3 builds failed in the last hour (`OPERATIONS_FAILED_BUILDS_PER_HOUR`) |
  | `operations.disk-space-low` | under 10 % free in the worker's temp folder or on `OPERATIONS_DATA_VOLUME_PATH` (`OPERATIONS_DISK_FREE_PERCENT_MIN`) |
  | `operations.backup-stale` | `OPERATIONS_BACKUP_MARKER_PATH` missing or older than 26 hours (`OPERATIONS_BACKUP_MAX_AGE_HOURS`) |
  | `operations.certificate-expiring` | the certificate at `OPERATIONS_TLS_CERTIFICATE_PATH` expires within 14 days (`OPERATIONS_CERTIFICATE_MIN_DAYS`) |
  | `operations.clamav-signatures-stale` | ClamAV's signatures older than 48 hours (`OPERATIONS_CLAMAV_SIGNATURES_MAX_AGE_HOURS`) |
  | `operations.check-failed` | a check could not run (its reason, scrubbed) |

  What to do when one fires: [runbooks.md](./runbooks.md) "The queue is backing up" (`queue-backlog`,
  `queue-stalled`, `failed-jobs`), "A build is stuck or failed" (`failed-builds`), "Storage is full"
  (`disk-space-low`), "Restore a backup" (`backup-stale`, the set-up's step 7), and "A dependency is down"
  for a service that stopped.

  A path that is not set skips its check with a log line. The production stack has to mount the data volume,
  the backup marker (touched by the backup job after each good backup) and the certificate read-only into
  the worker (P8-PL-04, P8-PL-06). The backup marker is mounted (P8-PL-07, 2026-12-17): the worker has the
  `backup-state` volume read-only at `/var/lib/zappyo-backup` and `OPERATIONS_BACKUP_MARKER_PATH` set to
  its `last-success` file (section 11). The certificate is mounted (2026-12-17): `docker-compose.prod.yml` mounts
  `${ZAPPYO_TLS_DIR}/origin.pem` alone, read-only, at `/run/zappyo-tls/origin.pem` and sets
  `OPERATIONS_TLS_CERTIFICATE_PATH`; the key is mounted into the proxy only, and `pnpm prod:check` fails if
  any other container mounts it. Run it by hand: `pnpm --filter @zappyo/worker run-job check-operations-health`.
- **CSP reports:** the website's policy reports to `/api/v1/security/csp-reports`; the API keeps the
  directive, the blocked host and the page path, logs them and counts them in Sentry as `csp-violation`.
- **Uptime:** an outside uptime checker (decision 0031 section 1) would cover the case where the whole server
  is down and Sentry hears nothing. **Not used at launch:** the owner checks the site by hand
  ([decision 0038](./decisions/0038-owner-launch-answers.md) point 5). Metrics and dashboards are not built for launch
  ([decision 0011](./decisions/0011-monitoring-and-ad-reports-come-later.md), decision 0031).

## 11. Backups

**The games live only in Garage.** Losing that disk without a backup loses the catalogue.

> **Not used at launch (2026-12-19, [decision 0038](./decisions/0038-owner-launch-answers.md) point 4).** The
> owner chose no backups: the timer is not installed, `ZAPPYO_DEPLOY_PRE_DEPLOY` is not set and the
> `BACKUP_*` values stay empty. The risk is accepted: losing the server or its disk loses the database and
> every game. The backup image and scripts below stay built and tested, so turning them on later is the steps
> in runbooks.md "Restore a backup" and this section.

| What | How | How often | Kept for |
|---|---|---|---|
| PostgreSQL | Compressed dump, encrypted, copied off the server | Daily; plus before every deploy | 30 days of dailies, 12 monthlies |
| Garage games and media buckets | Incremental sync to off-server storage | Daily | Current copy plus 30 days of deleted files |
| Quarantine bucket | Not backed up | — | Cleaned by retention rules |
| Redis | Not backed up — it holds only cache and queues that can be rebuilt | — | — |
| Server configuration | In Git (`infrastructure/`) | On every change | Forever |

A backup that has never been restored is not a backup. **Restore is tested** when backups are first set up
and then every three months; the date of the last test is written in the runbook.

**As built (P8-PL-07, 2026-12-17, [decision 0033](./decisions/0033-backups-from-one-container.md)).** One
image, `backup` (`infrastructure/docker/backup.Dockerfile`, scripts in `infrastructure/backup/`): `pg_dump`
and `pg_restore` from `postgres:18-alpine`, age 1.4.0 and rclone 1.76.1. It runs as uid 70, read-only, with
no capabilities, on the `data` network and on `offsite`, its only way out.

| What | How |
|---|---|
| Daily run | `zappyo-backup@<environment>.timer` (host systemd, `infrastructure/backup/systemd/`) at 03:15 UTC (+ up to 10 min), `Persistent=true`. It runs `deploy.sh compose <environment> run --rm backup` of the running release |
| Before each deploy | `ZAPPYO_DEPLOY_PRE_DEPLOY` in `/etc/zappyo/deploy.env` runs `backup database` with the release being deployed (runbooks.md, "Restore a backup", has the line); if it fails, nothing is deployed |
| Database | `pg_dump --format=custom` of everything (the analytics partitions are raw SQL, BE-0032), checked with `pg_restore --list`, encrypted with age to `BACKUP_AGE_RECIPIENTS` (public keys only; the private key is never on the server) |
| Buckets | `rclone sync --metadata` of the games and media buckets into `storage/<bucket>/current`; a changed or deleted file moves to `storage/<bucket>/deleted/<YYYY-MM-DD>/`. Quarantine is never copied. The container's Garage key (`STORAGE_BACKUP_*`) has the games and media buckets only |
| Off-server store | Any S3-compatible store that keeps object metadata (`BACKUP_S3_*`); the layout is under `<bucket>/<prefix>/`: `database/daily/zappyo-<UTC time>.dump.age`, `database/monthly/zappyo-<YYYY-MM>.dump.age`, `database/before-deploy/…`, `storage/…`. Production and staging use different prefixes or buckets |
| Retention | Every daily run deletes daily and before-deploy dumps older than 30 days, keeps the 12 newest monthly dumps (the month's first daily dump, copied on the store) and removes deleted-file folders older than 30 days. Names it does not recognise are left alone |
| Success marker | Only after a good daily run: `/var/lib/zappyo-backup/last-success` on the `backup-state` volume, read-only in the worker; `operations.backup-stale` fires after 26 hours (section 10). A failed run exits non-zero and leaves it alone |
| Restore | Into an empty database only, without the dump's grants (`pg_restore --no-privileges`: the app role does not exist yet on a new server; the `migrate` step after it grants them again, BE-0044); the steps are runbooks.md "Restore a backup" |

Times measured by `pnpm backup:check` on 2026-12-17 (a small stack: one game, 24 files, 285 KB encrypted
dump): daily backup 1.8 s; restore of the database 1.2 s, the `migrate` step 5.3 s, the buckets 0.9 s,
the whole restore to a healthy stack 40 s. A copy of the local development database (83 MB, 4,217 games,
58,637 audit entries) went through `pg_dump | pg_restore` in 2.3 s. A server's first copy of the games
bucket takes as long as its size needs; the timer allows 6 hours.

## 12. Disaster recovery

| Target | Value |
|---|---|
| Maximum data we accept losing | 24 hours |
| Maximum time to be back online | 4 hours |

> **Without backups (decision 0038 point 4) these targets cannot be met:** a lost server can be rebuilt from
> Git and the images, but its data cannot be restored. They apply again once backups are turned on.

Recovery outline (the full runbook: [runbooks.md](./runbooks.md), "Restore a backup"; tested end to end on
one machine by `pnpm backup:check`, section 11; the timed rehearsal from nothing on a real server waits for
the server, P8-PL-12):

1. Create a new server from the documented setup script.
2. Restore the PostgreSQL dump.
3. Restore the Garage buckets.
4. Deploy the last released images with the saved environment variables.
5. Point Cloudflare DNS at the new server.
6. Run the smoke tests.

The runbooks for smaller incidents are in the same file: a game or all ads switched off, a lost two-factor
device or a stolen admin account, a malicious game, a failed migration, Redis lost, a full disk, a stuck
build or a queue backing up.

## 13. Moving off a single server

Possible without redesign, because the apps are stateless and storage is behind one module. The order and
the signals are listed in [architecture.md](./architecture.md#11-growing-later). Moving game files to Amazon
S3 is a configuration change plus one copy, because the database stores keys and not URLs
([decision 0004](./decisions/0004-garage-storage-with-keys-only.md)).

**Measured capacity (P8-PL-10).** The load-test scripts (`tests/load/`, k6) and their results are in
[backend/performance.md](./backend/performance.md) section 6. Locally (one API process, a 5,000-game
catalogue, a shared 4-CPU machine) the API served 75 uncached page renders a second (164 requests a second,
p95 106 ms) and fell behind at 100; the first limit is PostgreSQL on the reads Redis does not keep, and the
next steps are listed there. The run on staging, at the owner's launch target (500 players, 50,000 visits a day, 1,000 connections at once: decision 0038 point 6, `tests/load/launch-target.js`), is still to come.

## 14. Launch checklist

Completed in Phase 8.

- [ ] Domains registered; DNS and TLS working for every host, including the game wildcard.
- [ ] All secrets set; no default passwords anywhere.
- [ ] Firewall allows only Cloudflare on 80/443; SSH is key-only.
- [ ] ~~Backups running and a restore tested.~~ Not at launch: the owner chose no backups (decision 0038
  point 4).
- [ ] Health checks and alerts live (no outside uptime checker: decision 0038 point 5).
- [ ] Error tracking live.
- [ ] Security headers verified on every host type.
- [ ] Unity header test passes against production.
- [ ] All 23 end-to-end scenarios pass on the release images (nightly), and the smoke set passes on staging
  (decision 0031 section 3).
- [ ] Core Web Vitals targets met on key pages.
- [ ] `robots.txt`, sitemap and Search Console verification in place; admin and game hosts are noindex.
- [ ] Policy pages written by the team (texts done, P8-BE-19; the owner fills in the `[OWNER: …]`
  placeholders), reviewed by a lawyer (decided 2026-12-05; scope in
  [security.md](./security.md#6-privacy-and-compliance-notes) section 6) and published.
- [ ] Consent tool (Cookiebot, decision 0038 point 7) live. Ads, `ads.txt` and the ad providers come after
  launch (decision 0038 point 17).
- [ ] Rollback rehearsed once.
- [ ] Every runbook in [runbooks.md](./runbooks.md) followed once on staging by someone who did not write it,
  and the disaster-recovery rehearsal timed against section 12's targets (P8-PL-12, P8-BE-13). After launch,
  by the owner's choice (decision 0038 point 15); the rehearsal waits for backups.
