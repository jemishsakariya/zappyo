# Glossary

Words we use in Zappyo, with one meaning each. Use these exact words in code, docs, UI text and commit
messages. If you need a new term, add it here first.

## Product words

| Term | Meaning |
|---|---|
| **Zappyo** | The product: a website where people play browser games for free, without installing anything. |
| **Player** (person) | A visitor who plays games. May be anonymous or have a player account. In code we say `visitor` for anonymous and `playerUser` for a registered one, to avoid mixing it up with the *game player* component. |
| **Admin** | A staff member who manages the platform through the admin panel. |
| **Developer** | An outside person or studio that makes games and submits them to Zappyo. Not a programmer on our team. |
| **Game** | One catalogue entry: title, slug, descriptions, media, categories, settings. A game has many builds. |
| **Game build** | One uploaded version of a game's files. Builds never change after processing (immutable). |
| **Active build** | The one build a published game is serving right now. Switching it is how we publish a new version or roll back. |
| **Game key** | A short random id used as the game's subdomain on the game domain, for example `g7k2m9xq`. It never changes, even if the slug changes, so the game keeps its saved browser storage. |
| **Integration method** | How a game reaches us: `ZIP_UPLOAD`, `FOLDER_UPLOAD`, `EXTERNAL_URL`, or `CUSTOM`. |
| **Age classification** | Who a game is for: `ALL_AGES` (the default), `CHILD_DIRECTED` (made for children, so ads are non-personalised only, Phase 5), `TEEN` or `MATURE`. Set by an admin on the game's Basic tab. |
| **Game type / engine** | The technology of the build: `UNITY_WEBGL`, `HTML5`, `PHASER`, `GODOT`, `CONSTRUCT`, `PLAYCANVAS`, `THREEJS`, `EXTERNAL_IFRAME`, `CUSTOM`. Detected automatically, can be overridden by an admin. |
| **Game player** (component) | The part of the game page that loads and shows the game: play button, loading bar, fullscreen, errors. |
| **Adapter** | A small piece of code that knows how to load one kind of game inside the game player. All adapters share one interface. |
| **Game SDK** | Our optional JavaScript library a developer can add to a game to talk to Zappyo (ads, progress, lifecycle events). |
| **Submission** | A game sent in by a developer through `/submit-game`. It is reviewed and may become a draft game. |
| **Collection** | A hand-picked list of games with its own page, for example "Best online games". |
| **Placement** | A named spot on a page where an ad may appear, for example `home_leaderboard`. |
| **Ad unit** | The provider-side id (for example an AdSense slot id) that fills a placement. |
| **Ad provider** | A company or source that supplies ads: AdSense, H5 Games Ads, Ad Manager, a direct sponsor, or our own promo. |
| **Consent tool (CMP)** | The Google-certified banner that asks visitors in the EU/UK for permission before personalised ads, analytics and error tracking. Zappyo's is Cookiebot (FE-0036). |
| **Homepage section** | One configurable block on the homepage (Trending, New this week, …). Admins order and toggle them. |
| **CMS page** | A page whose content admins edit: About, Privacy Policy, Terms, and so on. |

## Status words

Use these exact values. They are stored in the database and shown in the admin panel.

**Game publication status**

| Value | Meaning | Visible to the public? |
|---|---|---|
| `DRAFT` | Being prepared. | No |
| `IN_REVIEW` | Waiting for a reviewer. | No |
| `SCHEDULED` | Will publish automatically at a set time. | No |
| `PUBLISHED` | Live. | Yes |
| `HIDDEN` | Taken off the site, can be published again. | No |
| `ARCHIVED` | Retired. Kept for history. | No |

**Game build status**

| Value | Meaning |
|---|---|
| `UPLOADING` | Upload session open, files still arriving. |
| `QUEUED` | Upload finished, waiting for the worker. |
| `SCANNING` | Security checks and malware scan running. |
| `PROCESSING` | Extracting, detecting the entry point and engine, storing files. |
| `READY` | Safe to preview and publish. |
| `FAILED` | Processing stopped with an error. The error is saved. Can be retried. |
| `REJECTED` | Failed a security check. Can never be published. |

**Submission status**

`PENDING_EMAIL_VERIFICATION` → (`AWAITING_FILES` while the email is verified but the files are not
finished) → `SCANNING` → `PENDING_REVIEW` → `CHANGES_REQUESTED` / `APPROVED` / `REJECTED` → (`APPROVED` only)
`CONVERTED_TO_DRAFT`. A submission that is not verified and finished in time, or gets no new files after a
change request, becomes `EXPIRED`. `REJECTED`, `EXPIRED` and `CONVERTED_TO_DRAFT` are final. The full table
is `SUBMISSION_TRANSITIONS` ([decision 0028](./decisions/0028-phase-6-submission-rules.md) section 1).

**Content status** (CMS pages and blog posts): `DRAFT`, `SCHEDULED`, `PUBLISHED`, `UNPUBLISHED`.

**Admin account status**: `INVITED` (has not set a password yet), `ACTIVE` (can sign in), `DISABLED`
(cannot sign in).

**Plan and step status** (used in `plans/`): `Not started`, `In progress`, `Blocked`, `Done`.

## Technical words

| Term | Meaning |
|---|---|
| **Monorepo** | One Git repository that holds all apps and shared packages. |
| **Modular monolith** | One backend application split into clear modules. Not microservices. |
| **Module** | A self-contained backend feature folder (games, categories, ads, …) with its own routes, service and repository. |
| **Worker** | A separate process that runs slow background jobs (game processing, image resizing, email). |
| **Job** | One unit of background work in a BullMQ queue. |
| **Garage** | Our self-hosted file storage. It speaks the same protocol as Amazon S3. |
| **Bucket** | A top-level container in Garage. We use separate buckets for quarantine, games and media. |
| **Storage key** | The path of a file inside a bucket, for example `games/g7k2m9xq/builds/018f…/index.html`. The database stores keys, never full URLs. |
| **Quarantine** | The private bucket where uploads wait until they pass security checks. Nothing in it is ever served publicly. |
| **Game domain** | The domain whose subdomains serve game files: `zappyo.games` itself in production, so each game is one label under it, like `admin` ([decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md)), `games.localhost:8080` locally. Set through the `GAME_DOMAIN` environment variable and written `<GAME_DOMAIN>` in these docs. Each game gets its own host on it. Our cookies are never sent to it. |
| **Origin** | Scheme + host + port. Browsers keep storage and cookies separate per origin. Each game gets its own. |
| **Session** | A login record on the server, referenced by an HTTP-only cookie. |
| **TOTP** | The 6-digit code from an authenticator app. Optional for admins: off by default, turned on from My account. |
| **Permission** | One allowed action, written `resource.action`, for example `games.publish`. Roles are bundles of permissions. |
| **SSR / SSG / ISR** | Next.js rendering modes: on each request / at build time / regenerated in the background after a set time or on demand. |
| **Contract** | The Zod schema that defines an API request or response. Shared by the API, the website and the admin panel. |
| **ADR** | Architecture Decision Record. One file in a `decisions/` folder. |
