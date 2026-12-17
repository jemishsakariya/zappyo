# Deployment

How Zappyo runs in production and how changes reach it.

> **Status:** target design. Infrastructure files are created in Phase 1 (local development) and Phase 8
> (production). The main domain is `zappyo.games`. The hosting provider and server size are **not decided**:
> the owner will choose after the platform is built (2026-12-04), so nothing in this file may depend on one
> provider. Games are served under `play.zappyo.games` ([decision 0016](./decisions/0016-game-hosts-under-play-zappyo-games.md)).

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
| Staging | A production-like copy for final checks and for testing with real ad test modes | A second, smaller server or a separate Compose project — set up in Phase 8 |
| Production | The live site | The VPS |

Every environment uses the same Docker images. Only environment variables differ.

## 3. Containers

| Container | Image | Notes |
|---|---|---|
| `proxy` | Nginx | Routes hosts, sets game headers, terminates origin TLS |
| `web` | Built from `infrastructure/docker/web.Dockerfile` | Next.js standalone output |
| `admin` | Built from `infrastructure/docker/admin.Dockerfile` | Next.js standalone output |
| `api` | Built from `infrastructure/docker/api.Dockerfile` | Fastify |
| `worker` | Built from `infrastructure/docker/worker.Dockerfile` | BullMQ; needs temp disk space for extraction: each build being processed uses up to its extracted size in `WORKER_TEMP_DIR` (default: the system temp folder) |
| `postgres` | Official PostgreSQL 17 or 18 | Data on a named volume |
| `redis` | Official Redis or Valkey | Persistence on, for queues |
| `garage` | Official Garage | Data on block storage |
| `clamav` | Official ClamAV | Virus definitions update automatically. Its size limits (`CLAMD_CONF_StreamMaxLength`, `MaxScanSize`, `MaxFileSize`, `MaxFiles`, and `AlertExceedsMax yes`) are set above the upload limits, as in `docker-compose.yml` |

Images are multi-stage builds, run as a non-root user, and contain only what the app needs to run.

**As built (P1-PL-07, 2026-12-05).** Every image starts from `node:24-alpine` and is built from the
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
- Known follow-up (Phase 8): the API and worker images carry the Prisma CLI and its peers (about 390 MB of
  `node_modules`), because `@prisma/client` pulls them in. Trim them before launch.

## 4. The reverse proxy

The proxy does five jobs:

1. **Routes by host:** main site → `web`; admin host → `admin`; `/api/*` on either → `api`; assets host and
   game hosts → Garage. An upload host passes signed multipart uploads from browsers to Garage's S3 API
   ([AD-0005](./adminpanel/decisions/AD-0005-uploads-go-from-browser-to-storage.md); its address is
   `STORAGE_PUBLIC_ENDPOINT`). Its name is chosen with the production proxy (P8-PL-04); the quarantine
   bucket's CORS rule allows only the admin and main site origins.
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

## 5. Cloudflare

| Setting | Value |
|---|---|
| DNS | All hosts proxied through Cloudflare, including the wildcard `*.play.zappyo.games` for game and preview hosts |
| TLS | Full (strict), with an origin certificate on the server. The edge certificate must cover `*.play.zappyo.games`, a wildcard one level deeper than Cloudflare's free certificate covers: it needs Cloudflare's paid Advanced Certificate Manager or an equivalent. Check the price when the hosting is chosen |
| Game domain caching | Cache everything; long edge and browser lifetimes; build URLs are immutable |
| Assets host caching | Cache everything, long lifetime |
| Main site | Respect the cache headers the site sends; never cache `/api/*` or anything with a session cookie |
| Admin host | No caching. Optionally behind Cloudflare Access |
| Preview hosts | Bypass cache |
| Compression | Left on for HTML, CSS and JS; **off for the game domain's pre-compressed files** |
| Firewall | Bot protection on; rate limiting on forms and login; Turnstile for public forms |
| Emergency purge | The worker's `disable-game-origin` job purges a disabled game's HTML from the edge. It needs a Cloudflare API token limited to cache purge on the game zone; the call is added with the Cloudflare setup (until then the job logs that there is nothing to purge, and HTML expires after 60 seconds) |

## 6. Configuration and secrets

- All configuration is environment variables, validated at startup.
- Production secrets live in a `.env` file on the server with restricted permissions, or in the host's secret
  store. They are never in Git and never in images.
- GitHub Actions gets deploy credentials from encrypted repository secrets.
- Rotate a secret by changing the variable and redeploying; `ENCRYPTION_KEY` also needs its stored values
  re-encrypted. The steps for each secret are the runbook "Rotate a secret" in [runbooks.md](./runbooks.md)
  (P8-BE-04).
- Database connections: each API and worker process keeps a pool of `DATABASE_POOL_MAX` (default 10). One API
  and one worker use 20 of PostgreSQL's default 100 (`max_connections`); keep the total under 80 when adding
  replicas ([backend security](./backend/security.md) section 15, P8-BE-07).

## 7. CI/CD pipeline

```text
Pull request ─► lint ─► type-check ─► unit tests ─► integration tests ─► build ─► e2e smoke
Merge to main ─► all of the above ─► build images ─► push to registry ─► deploy to staging ─► full e2e
Release tag ─► deploy the tested images to production ─► health checks ─► done (or automatic rollback)
```

- Images are tagged with the Git commit, so any version can be redeployed exactly.
- Production gets the **same images** that passed on staging. Nothing is rebuilt for production.
- Database migrations run as a separate step before the new app containers start.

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

## 10. Logging and monitoring

- **Now:** structured JSON logs from Pino, written to container output and kept with rotation. Every line
  carries the request id or job id. No line may hold a secret, an email address or a client IP address;
  `pnpm logs:scan <file>…` checks a log for them ([backend security](./backend/security.md) section 14).
- **Before public launch** (Phase 8), per the tech stack sheet: error tracking (Sentry), uptime checks,
  alerts on failed jobs, disk space, queue length and error rate; metrics and dashboards as needed
  ([decision 0011](./decisions/0011-monitoring-and-ad-reports-come-later.md)).

## 11. Backups

**The games live only in Garage.** Losing that disk without a backup loses the catalogue.

| What | How | How often | Kept for |
|---|---|---|---|
| PostgreSQL | Compressed dump, encrypted, copied off the server | Daily; plus before every deploy | 30 days of dailies, 12 monthlies |
| Garage games and media buckets | Incremental sync to off-server storage | Daily | Current copy plus 30 days of deleted files |
| Quarantine bucket | Not backed up | — | Cleaned by retention rules |
| Redis | Not backed up — it holds only cache and queues that can be rebuilt | — | — |
| Server configuration | In Git (`infrastructure/`) | On every change | Forever |

A backup that has never been restored is not a backup. **Restore is tested** when backups are first set up
and then every three months; the date of the last test is written in the runbook.

## 12. Disaster recovery

| Target | Value |
|---|---|
| Maximum data we accept losing | 24 hours |
| Maximum time to be back online | 4 hours |

Recovery outline (the full runbook is written in Phase 8, in [runbooks.md](./runbooks.md), the one place for
every runbook):

1. Create a new server from the documented setup script.
2. Restore the PostgreSQL dump.
3. Restore the Garage buckets.
4. Deploy the last released images with the saved environment variables.
5. Point Cloudflare DNS at the new server.
6. Run the smoke tests.

## 13. Moving off a single server

Possible without redesign, because the apps are stateless and storage is behind one module. The order and
the signals are listed in [architecture.md](./architecture.md#11-growing-later). Moving game files to Amazon
S3 is a configuration change plus one copy, because the database stores keys and not URLs
([decision 0004](./decisions/0004-garage-storage-with-keys-only.md)).

## 14. Launch checklist

Completed in Phase 8.

- [ ] Domains registered; DNS and TLS working for every host, including the game wildcard.
- [ ] All secrets set; no default passwords anywhere.
- [ ] Firewall allows only Cloudflare on 80/443; SSH is key-only.
- [ ] Backups running and a restore tested.
- [ ] Health checks, uptime monitoring and alerts live.
- [ ] Error tracking live.
- [ ] Security headers verified on every host type.
- [ ] Unity header test passes against production.
- [ ] All 23 end-to-end scenarios pass on staging.
- [ ] Core Web Vitals targets met on key pages.
- [ ] `robots.txt`, sitemap and Search Console verification in place; admin and game hosts are noindex.
- [ ] Policy pages written by the team, reviewed by a lawyer (decided 2026-12-05; scope in
  [security.md](./security.md#6-privacy-and-compliance-notes) section 6) and published.
- [ ] Application sent to add `play.zappyo.games` to the Public Suffix List ([decision 0016](./decisions/0016-game-hosts-under-play-zappyo-games.md)).
- [ ] Consent tool live; `ads.txt` published; ad providers in the correct mode.
- [ ] Rollback rehearsed once.
