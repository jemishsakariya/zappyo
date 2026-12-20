# Architecture

How the parts of Zappyo fit together. Read [project-understanding.md](./project-understanding.md) first for
*what* the system does; this file explains *how* it is arranged.

> **Status:** target design, partly built. Phase 1 (finished 2026-12-05) built the four apps, the shared
> packages and the local Docker services; game hosting and its proxy arrive in Phase 2 and production hosting
> in Phase 8. Update this file when the real system differs.

## 1. The big picture

```mermaid
flowchart TB
    visitor([Visitors]) --> cf[Cloudflare: CDN + firewall]
    admin([Admins]) --> cf
    dev([Developers]) --> cf

    cf --> proxy[Reverse proxy on our server]

    proxy -->|zappyo site| web[apps/web — public Next.js]
    proxy -->|admin site| adminapp[apps/admin — admin Next.js]
    proxy -->|"/api on either site"| api[apps/api — Fastify]
    proxy -->|game domain| garage[(Garage file storage)]
    proxy -->|assets host| garage

    web --> api
    adminapp --> api

    api --> pg[(PostgreSQL)]
    api --> redis[(Redis: cache, rate limits, queues)]
    api --> garage

    redis --> worker[apps/worker — BullMQ jobs]
    worker --> pg
    worker --> garage
    worker --> clam[ClamAV]
    worker --> smtp[SMTP server]
```

Five things run on our server: the public website, the admin panel, the API, the worker, and the reverse
proxy. Three data stores sit behind them: PostgreSQL, Redis and Garage. Cloudflare sits in front of
everything.

## 2. Domains

The main domain is **`zappyo.games`** (confirmed by the owner on 2026-12-04). **Every host is one label
under it**, so Cloudflare's free Universal certificate (`zappyo.games` and `*.zappyo.games`) covers them
all; there are no nested names such as `{game}.play.zappyo.games`. Games are served from their own hosts,
named by the game's key ([decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md),
which replaced the `play.` level of [decision 0016](./decisions/0016-game-hosts-under-play-zappyo-games.md)).
The code reads the game domain from the `GAME_DOMAIN` environment variable (`zappyo.games` in production),
so the other docs write it as `<GAME_DOMAIN>`. All domain names are configuration, never hardcoded.

| Host | Serves | Notes |
|---|---|---|
| `zappyo.games` | Public website | `/api/*` on this host is routed to the API |
| `www.zappyo.games` | Nothing | Sends visitors to `zappyo.games` |
| `admin.zappyo.games` | Admin panel | `/api/*` on this host is routed to the API. Never indexed, never framed |
| `assets.zappyo.games` | Images and other trusted media | Read-only, cached hard |
| `uploads.zappyo.games` | Signed uploads from browsers to quarantine | Only signed `PUT`s and signed reads |
| `{gameKey}.zappyo.games` | One published game's files | One host, and so one origin, per game. Never the website's origin. The key is random and never changes (`g7k2m9xq4p`); production keys start with `g` |
| `preview-{gameKey}.zappyo.games` | Private preview of a build | Needs a short-lived signed token in the path. Never cached |

**Staging** uses the same domain and certificate, one label deep as well: `staging.zappyo.games`,
`staging-www.`, `staging-admin.`, `staging-assets.`, `staging-uploads.zappyo.games`, and games at
`s{…}.zappyo.games` / `preview-s{…}.zappyo.games` (staging game keys start with `s`). Every staging name
starts with `s` and no production name does, so one Cloudflare rule sends staging to its own port
([deployment.md](./deployment.md) section 5).

Why a host per game: a game is untrusted code. On its own origin it cannot read our pages, our cookies
(host-only and HTTP-only) or another game's saved data. Because game hosts share the `zappyo.games`
*site* (and, with one-label hosts, always will: no Public Suffix List entry is possible), the browser may
attach our cookies to requests a game sends to our hosts; the API refuses those with an exact `Origin`
check and a CSRF token. The full list of protections is rule 5 of
[decision 0016](./decisions/0016-game-hosts-under-play-zappyo-games.md), and the risks are listed in
[decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md).

## 3. The apps

| App | Job | Talks to |
|---|---|---|
| `apps/web` | Renders public pages on the server for SEO; hosts the game player | API only |
| `apps/admin` | The admin interface | API only (and uploads straight to storage with signed URLs) |
| `apps/api` | All business rules and data access; issues signed upload URLs; checks permissions | PostgreSQL, Redis, Garage |
| `apps/worker` | Slow and scheduled work: game processing, scanning, image resizing, email, analytics rollups, cleanup | PostgreSQL, Redis, Garage, ClamAV, SMTP |

**Rules that never bend:**

1. Browser apps never touch the database or storage directly. They go through the API.
2. Game files never pass through the API, the website or the admin app. Uploads go browser → storage;
   downloads go storage → proxy → Cloudflare → browser.
3. Slow work never happens inside a web request. It becomes a job.
4. The API and the worker are stateless. All state is in PostgreSQL, Redis or Garage. That is what lets us
   run several copies later.

## 4. The backend is a modular monolith

One API application, split into modules. Each module owns its routes, business rules and database queries.

```text
health · admin-auth · admin-users · audit-logs · settings
uploads · games · game-builds · categories · tags · media
collections · homepage · search · player-auth · player-library
seo · pages · blogs · faqs · navigation
advertisements · developers · submissions · contact · game-reports
analytics · system
```

- A module is a Fastify plugin in its own folder. The list with one line per module is in
  [backend/README.md](./backend/README.md).
- Modules call each other only through each other's **service** functions — never by reaching into another
  module's database queries.
- Because of that boundary, game processing, analytics, advertising or search can be moved into their own
  service later without rewriting the rest
  ([decision 0002](./decisions/0002-modular-monolith-in-a-monorepo.md)).

Details: [backend/README.md](./backend/README.md).

## 5. Key flows

### 5.1 A visitor opens a game page

```mermaid
sequenceDiagram
    participant B as Browser
    participant CF as Cloudflare
    participant W as apps/web
    participant A as apps/api
    B->>CF: GET /games/car-racing
    CF->>W: forward (or serve cached HTML)
    W->>A: get published game by slug (private network)
    A-->>W: game data (cached in Redis)
    W-->>B: full HTML: title, descriptions, FAQ, related games, JSON-LD
    Note over B: The game itself is NOT loaded yet
```

The page is complete and indexable without the game. Pages are cached and refreshed on demand when an admin
changes something.

### 5.2 The visitor presses Play

```mermaid
sequenceDiagram
    participant B as Browser (game page)
    participant G as {gameKey}.zappyo.games
    B->>B: check browser support (WebGL, device, orientation)
    B->>G: create sandboxed iframe → /{buildId}/index.html
    G-->>B: game files (from Cloudflare cache, originally from Garage)
    B-->>B: game posts "ready" through postMessage (if it uses the SDK)
    B->>B: record analytics events (launch attempt, loaded)
```

The iframe is created only now. The game talks to the page only through validated `postMessage` events.
Details: [frontend/game-player.md](./frontend/game-player.md).

### 5.3 An admin uploads and publishes a game

```mermaid
sequenceDiagram
    participant U as Admin browser
    participant A as apps/api
    participant S as Garage
    participant Q as Redis queue
    participant K as apps/worker
    participant D as PostgreSQL
    participant W as apps/web
    U->>A: create upload session
    A-->>U: signed multipart upload URLs
    U->>S: upload file parts to the quarantine bucket
    U->>A: complete upload
    A->>Q: add "process build" job
    A-->>U: 202, build status QUEUED
    K->>S: read from quarantine
    K->>K: scan → validate → extract → detect entry point and engine
    K->>S: write immutable build to the games bucket
    K->>D: save build status READY
    U->>A: poll build status
    U->>U: preview build on preview-{gameKey} host with a signed token
    U->>A: publish (activate build)
    A->>D: one transaction: set active build + status PUBLISHED
    A->>W: refresh cache tags for the game and lists
```

Publishing a new version or rolling back is the same last step: pointing the game at a different immutable
build. Nothing is copied or overwritten, so it is instant and safe.
Details: [backend/game-pipeline.md](./backend/game-pipeline.md).

### 5.4 A developer submits a game

Public form → the same upload path into quarantine → email verification → the same security pipeline →
reviewers see it in the admin panel → approve → a **draft** game is created → normal admin review →
publish. A submission never becomes public on its own.

## 6. How game files are served

- Processed builds live in the games bucket under `games/{gameKey}/builds/{buildId}/…`.
- The reverse proxy maps the host `{gameKey}.<GAME_DOMAIN>` and the path `/{buildId}/…` to that storage
  location and adds the right headers: MIME type, `Content-Encoding` for pre-compressed Unity files, security
  headers, and long-lived immutable cache headers.
- Cloudflare caches the result, so our server answers each file roughly once per cache region.
- Build URLs are immutable. A new version is a new `buildId`, so caches never serve stale files.
- Game hosts send `X-Robots-Tag: noindex` so build files do not compete with game pages in search.

## 7. Caching layers

| Layer | Caches | Refreshed by |
|---|---|---|
| Cloudflare | Game files (immutable), media, static site assets | New URLs per build; purge only in emergencies |
| Next.js | Rendered public pages and API data | Cache tags refreshed on demand after admin changes; a time limit as a safety net |
| Redis | Hot API reads (settings, navigation, homepage, popular lists), sessions, rate limits | Explicit invalidation in the service that changes the data; a TTL as a safety net |
| PostgreSQL | Source of truth | — |

Every cache has an owner and an invalidation rule. Details: [backend/caching.md](./backend/caching.md).

## 8. Advertising architecture

```mermaid
flowchart LR
    adminui[Admin panel: providers, placements, units, campaigns] --> api
    api[API: ads module] --> pg[(PostgreSQL)]
    api -->|public ad config: safe ids only| web
    web[Website: AdSlot components] --> registry[packages/ad-providers: adapter registry]
    registry --> adsense[AdSense adapter]
    registry --> h5[H5 Games Ads adapter]
    registry --> internal[Internal promo adapter]
    game[Game in iframe] -->|SDK: requestAd| web
    cmp[Consent tool] --> registry
```

- Pages contain **named placement slots**, not ad code. A slot asks "what should show in `home_leaderboard`
  on this device, for this page?" and the answer comes from admin-managed configuration.
- Each provider is an adapter behind one interface. Adding a provider means adding an adapter, not editing
  pages or game management.
- In-game ads (interstitial, rewarded) are requested by the game through the SDK, at natural breaks, and
  served only by an approved provider integration.
- Consent is checked before any personalised ad loads. If ads fail, are blocked or are switched off, the page
  and the game keep working.
- Secrets and reporting credentials stay in the API; the browser only receives public ids.

Details: [frontend/ads-and-consent.md](./frontend/ads-and-consent.md).

## 9. Analytics architecture

Browser events go to a small ingestion endpoint, are pushed to a queue, and are written in batches by the
worker. Scheduled jobs roll them up into daily summary tables per game and per site. Reports and the
"popular" and "trending" lists read the summaries, never the raw events. Details:
[backend/analytics.md](./backend/analytics.md).

## 10. Security architecture in one page

- Untrusted games are isolated by domain, by subdomain, by iframe sandbox, by permissions policy and by a
  per-game content security policy.
- The admin panel is a separate app on its own host, with its own session cookie and optional two-factor (decision 0019).
- Uploads land in a private quarantine bucket and are scanned and validated before anything is extracted to
  a servable location. Uploaded code is never executed on our servers.
- Every API input is validated with Zod. Every admin route needs a named permission. Sensitive actions are
  written to the audit log.

The full threat model is in [security.md](./security.md).

## 11. Growing later

We start on one server ([decision 0010](./decisions/0010-single-server-docker-compose-at-launch.md)). The
design allows these steps in this order, each only when measurements say it is needed:

| Signal | Step |
|---|---|
| The database competes with the apps for memory or disk | Move PostgreSQL to a managed service |
| Web or API CPU is the limit | Run several web and API containers behind the proxy (they are stateless) |
| Game processing delays other jobs | Give the worker its own server; add workers |
| Disk fills with game files | Add block storage, or move the buckets to another S3-compatible provider such as Amazon S3 (new environment variables plus one copy; no database changes) |
| Search is slow or too simple | Add a search engine behind the search module |
| Analytics slows PostgreSQL | Move raw events to a dedicated analytics store |
| One module needs its own scaling or team | Extract that module into a service along its existing boundary |

## 12. Architecture rules checklist

Use this when reviewing any design or pull request.

- [ ] No untrusted game content is served from the main site, the admin site or the assets host.
- [ ] No large file passes through an application server.
- [ ] No slow work runs inside a request.
- [ ] No browser app reaches the database or storage directly.
- [ ] No module reaches into another module's database queries.
- [ ] No business configuration is hardcoded.
- [ ] Every cache has an invalidation rule.
- [ ] Every new external dependency is recorded in [tech-stack.md](./tech-stack.md) with a decision record.
