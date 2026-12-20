# Caching

What the backend caches, how keys are named, how long things live, and how the website learns that data
changed.

> **Status:** built and tested; sections 3 to 8 were checked against the code in P8-BE-09 and the status
> again at the final docs pass (P8-BE-14, 2026-12-17). The Redis helpers are `apps/api/src/common/cache/redis.ts`
> (client and key builder) and `cache.ts` (`getOrLoad(name, { ttlSeconds, schema, group }, load)`,
> `invalidate(names)`, `invalidateGroups(groups)`); `cached-reads.ts` names every cached read and
> `cache-invalidator.ts` clears the Redis groups and queues the website refresh after a commit. Section 4 is
> the full list of what is cached, with the step that built each entry.

## 1. Three layers of cache

| Layer | Caches | Owner |
|---|---|---|
| Cloudflare | Game files and media (immutable URLs); public pages where configured | [../deployment.md](../deployment.md) |
| Next.js (the website) | Rendered pages and API data, by **cache tag** | Frontend docs ([../frontend/README.md](../frontend/README.md)) |
| Redis (the API) | Sessions, rate limits, a few expensive query results | This file |

The website's cache does most of the work for public pages. The API's Redis cache is small on purpose: every
cached thing needs a rule for when it is thrown away, and each rule is a place for bugs.

## 2. Rules

1. **Measure first.** Do not cache a query until it is shown to be slow or very frequent.
2. **Every cached value has a TTL and an invalidation rule,** both written in the table below.
3. **Cache reads only through the cache helper** (`common/cache/`). It handles key prefixes, JSON, TTLs and
   failures.
4. **Redis down must not take the site down.** A cache read that fails falls back to the database and logs a
   warning. (Sessions fall back to Postgres. Rate limits fail closed on login routes and open elsewhere.)
5. **Never cache admin responses.** They are `Cache-Control: no-store`, set for every `/v1/admin/` route by
   the admin route guard (`common/auth/permission-guard.ts`, P2-BE-25).
6. **Never cache per-visitor data in a shared key.**
7. **Invalidate after the transaction commits,** never inside it.

## 3. Redis key naming

```text
zappyo:{env}:{area}:{rest}
```

| Area | Example key | Value |
|---|---|---|
| `sess:admin` | `zappyo:prod:sess:admin:{tokenHash}` | Session record with permissions |
| `sess:player` | `zappyo:prod:sess:player:{tokenHash}` | Session record |
| `rl` | `zappyo:prod:rl:{bucket}:{subjectHash}` (e.g. `rl:admin-login:…`; the first 32 hex characters of the keyed hash of `ip:{address}` or `session:{token}`) | Rate-limit counter |
| `idem` | `zappyo:prod:idem:{routeHash}:{key}` | Stored response for an idempotency key (`routeHash`: the first 24 hex characters of the SHA-256 of method and route) |
| `cache` | `zappyo:prod:cache:homepage:v{n}`, `zappyo:prod:cache:version:{group}`, `zappyo:prod:cache:game-origin:{gameKey}` | A cached query result (section 4), a group's version counter |
| `analytics` | `zappyo:prod:analytics:buffer`, `zappyo:prod:analytics:salt:{date}` | Event buffer list (at most 200,000 events); the day's visitor-hash salt (kept 2 days) |
| `bull` | `zappyo:prod:bull:…` | BullMQ's own keys (prefix set in config) |

`{env}` keeps development, test and production apart even on a shared Redis. These six areas are the only
ones the key builder accepts (`RedisArea` in `apps/api/src/common/cache/redis.ts`). Admin lockouts are kept
in PostgreSQL (`admin_users.locked_until`), not in Redis (P8-BE-09 removed the unused `lock` and `origin`
areas).

The last accepted two-factor step is **not** in Redis: it is `admin_users.totp_last_used_step`, claimed
with a conditional update, so a Redis flush can never allow a code to be used twice. Tests add one more segment after
`{env}` (`zappyo:test:{fileScope}:…`) so test files never share keys.

The client never queues commands while Redis is down: each command fails at once, so the caller falls back
(rule 4). It keeps reconnecting in the background and logs at most one warning every 10 seconds.

## 4. What is cached in Redis

| What | Key | TTL | Thrown away when |
|---|---|---|---|
| Admin session + permission set | `sess:admin:{tokenHash}` | 60 seconds | Logout, revocation, password change, role or permission change, account disabled |
| Player session | `sess:player:{tokenHash}` | 60 seconds (never longer than the session has left) | Logout, revocation, password change, account deleted |
| Public settings (`GET /v1/settings`, also read by maintenance mode) | `cache:settings:public:v{n}` (group `settings:public`) | 10 minutes | Built (P1-BE-21; a read group since P6-BE-15): every change tagged `settings`: any settings group saved, an ad provider saved, and the `developer-terms` page published, unpublished or deleted (it decides `submissionsOpen`) |
| Navigation menus (`GET /v1/navigation`) | `cache:navigation:v{n}` (group `navigation`) | 10 minutes | Built (P4-BE-13): every change tagged `navigation`: a menu or item changes (`navigation.cache-tags.ts`), and a category, a public CMS page or a public collection a menu can link to changes |
| Homepage sections with games | `cache:homepage:v{n}` (group `homepage`) | 5 minutes | Built (P3-BE-08): every change tagged `home` (a section, a game shown there published, unpublished or listed differently, a category or collection change; trending recomputed, Phase 7) |
| Category tree with counts | `cache:categories:v{n}` (group `categories`) | 10 minutes | Built (P3-BE-08): every change tagged `categories` (a category changes; a game is published, unpublished or re-categorised) |
| Game lists: the first page of each unfiltered order | `cache:games:list:{sort}:{pageSize}:v{n}` (group `games:list`) | 5 minutes | Built (P3-BE-08): every change tagged `games` (a game listed differently, published or unpublished; the manual order; a category change; `compute-trending`, Phase 7). Later pages and filtered lists are not cached |
| Public ad config (`GET /v1/ads/config`, the whole site: decision 0027 point 5) | `cache:ads:config:v{n}` (group `ads`) | 5 minutes | Built (P5-BE-07, P5-BE-12): every change tagged `ads`: a provider, placement, unit or campaign saved, the emergency switch, the `ads` or `consent` settings group, `ads.txt`. A provider's `test-connection` changes no public value and refreshes nothing. Campaigns that have not ended come with their dates, so a campaign starting or ending needs no refresh: the website compares the dates |
| `ads.txt` (`GET /v1/ads/ads-txt`) | `cache:ads:txt:v{n}` (group `ads`) | 10 minutes | Built (P5-BE-08): every change tagged `ads` |
| SEO settings (the `seo` group's values) | `cache:settings:seo:v{n}` (group `seo`) | 10 minutes | Built (P4-BE-02): every change tagged `settings` or `seo`. Read for every `seo` block and before each signed-in admin write (the trusted link hosts the sanitiser reads) |
| Public SEO settings (`GET /v1/seo/settings`, with the fixed pages' values) | `cache:seo:public:v{n}` (group `seo`) | 10 minutes | Built (P4-BE-02): every change tagged `settings` or `seo` (SEO settings saved, a fixed page's override saved) |
| Robots rules | No key of their own (P4-BE-04): built from the cached SEO settings and a fixed list | — | — |
| Redirect lookup (`GET /v1/seo/redirects/resolve`) | `cache:seo:redirect:{sha256 of the path}:v{n}` (group `seo`) | 10 minutes (misses too) | Built (P4-BE-03): every change tagged `seo`: a redirect saved or deleted, a public address moved (slug change, merge), and the SEO settings. The key never holds the path |
| Game-origin gate and headers | `cache:game-origin:{gameKey}` | 10 seconds (the proxy keeps the answer 5 seconds more) | Built (P2-BE-19, P2-BE-21): after every status change, disable or enable, delete or restore, saved runtime configuration, and build activation |
| Search suggestions | `cache:search:suggest:{sha256 of the text}:v{n}` (group `search:suggest`) | 2 minutes | Built (P3-BE-08): every change tagged `games`, so an unpublished game leaves the suggestions at once. The key never holds the text |
| Player settings (the rating minimum) | `cache:settings:player:v{n}` (group `settings`) | 10 minutes | Built (P3-BE-12): every change tagged `settings` (any settings group saved). Read on every game list and game page for the rating summary ([BE-0022](./decisions/BE-0022-ratings-and-the-anonymous-voter.md)) |
| Games settings (the player defaults) | `cache:settings:games:v{n}` (group `settings`) | 10 minutes | Built (P7-BE-10): every change tagged `settings`. Read on every game page, play answer, admin runtime configuration read and game-origin check for a game without its own runtime configuration ([BE-0031](./decisions/BE-0031-administration-jobs-and-feature-flags.md)) |
| Idempotency results | `idem:{routeHash}:{key}` | 24 hours; 60 seconds while the first request runs | Built (P6-BE-02): a refused or failed request deletes its key at once (`apps/api/src/common/http/idempotency.ts`) |

**When Redis is down** (checked against the code in P8-BE-09, drilled in P8-BE-10: [performance.md](./performance.md) section 7; rule 4): every cached
read above loads from PostgreSQL and logs a warning (`cache read failed; loading from the source`); the
admin and player sessions are read from PostgreSQL; the game-origin check loads its answer every time;
a request with an `Idempotency-Key` is refused with `503 SERVICE_UNAVAILABLE` (it cannot promise to run
once); analytics events are dropped and counted (the buffer and the day's salt live in Redis); each rate
limit bucket fails open or closed as `failClosed` says (`buckets.ts`). Nothing waits: the client sends no
command while disconnected and each command gives up after 2 seconds.

Not cached in Redis: single game pages, category pages, blog posts and CMS pages. The website caches those by
tag, and the database answers them quickly with the right indexes. Their `seo` block (P4-BE-02) costs one small
query for the page's override row; the settings it merges come from the cached `seo` group.

A vote does not refresh any cache: the like and dislike counts on tiles and game pages may be a few minutes
old, while the rating buttons read the live `GET /v1/games/{slug}/rating` (decision BE-0022). Saving the
`player` settings group refreshes the game lists and the homepage (tags `games` and `home`).

Groups of keys (for example all `cache:games:list:*`) are cleared with a **version counter**, not by scanning
keys: the key includes `v{n}` (`n` kept at `cache:version:{group}`), and invalidation increases `n`. Old keys
simply expire. A read that started before a change stores its old value under the old version, where nobody
looks any more; deleting a single key could not promise that.

The groups and their time limits are in `apps/api/src/common/cache/cached-reads.ts` (`CACHED_READS`). The
cache invalidator (section 7) makes them stale with the website's tags, through `cachedReadGroupsFor(tags)`:
`home` → the homepage, `categories` → the tree, `games` → the game lists and the suggestions, `settings` → the public settings (`settings:public`), the `settings` group (the `player` and `games` settings) and the `seo` group, `seo` → the `seo` group (the SEO settings, the public SEO settings and the redirect lookups), `navigation` → the `navigation` group (the public menus), `ads` → the `ads` group (the public ad configuration and `ads.txt`, P5-BE-12). So a read is
thrown away by the same rule that refreshes the website page showing it. A change made straight in the
database (a test, a manual fix) is seen when the values expire; tests call `forgetCachedReads`
(`apps/api/test/helpers/cached-reads.ts`).

Why these reads (the `player` settings read was added by P3-BE-12, because every game list needs the rating minimum; the other four measured at P3-BE-08 with 300 public games, local database): the homepage ran 14 statements
(about 16 ms), the suggestions 8 (about 12 ms, and the browser asks for them as the visitor types, past the
website's cache), each game list page 6 (about 7 ms), the category tree 2 (about 3 ms, but its counts grow with
the catalogue and every page shows the tree). Category, tag, collection and game pages are not cached in
Redis: the website caches them by tag.

## 5. Website cache tags

The website caches API data with tags. The tag names are owned by the frontend and listed in its routing doc;
the backend must use exactly these names.

| Tag | Covers |
|---|---|
| `settings` | Site name, logo, default theme, feature switches |
| `navigation` | Header, sidebar and footer menus |
| `home` | Homepage sections and their game lists |
| `games` | Every list of games (new, popular, trending, all) |
| `game:{slug}` | One game page |
| `categories` | The list of categories |
| `category:{slug}` | One category page |
| `tags` | The list of tags |
| `tag:{slug}` | One tag page |
| `collections` | The list of collections |
| `collection:{slug}` | One collection page |
| `pages` | The list of CMS pages |
| `page:{slug}` | One CMS page |
| `blog` | Blog lists |
| `blog-post:{slug}` | One blog post |
| `blog-category:{slug}` | One blog category page |
| `faqs` | Global FAQ |
| `ads` | The public ad configuration and `ads.txt`: providers, placements, units, campaigns, the `ads` and `consent` settings |
| `seo` | SEO defaults, robots rules, redirects, verification codes |

If a tag is added, renamed or removed, change it here and in the frontend doc in the same commit.

## 6. Which action refreshes which tags

| Action | Tags |
|---|---|
| Game published, unpublished, archived, disabled, deleted, restored | `game:{slug}`, `games`, `home`, `categories`, `tags`, `category:{slug}` for each of its categories, `tag:{slug}` for each of its tags, `collection:{slug}` for each published collection it is in, and `collections` when there is one |
| Public game edited: a listing field (title, slug, short description, categories, primary category, tags, featured, devices, game type, integration method), media or status | The same full set as above |
| Public game edited: anything else (description, content, SEO, FAQs, runtime config, external source) | `game:{slug}` |
| Game that is not public before or after the change (a draft, a refused change) | Nothing |
| Game slug changed | Old and new `game:{slug}`, the full set above, and `seo` |
| Active build changed (new version or rollback) | `game:{slug}` |
| Runtime config saved | `game:{slug}` |
| Manual game order changed | `games`, `home` |
| Category created, edited, reordered, merged, deleted | `categories`, `category:{slug}`, `home`, `navigation`, `games`; when a category is renamed, moved, hidden, merged or deleted, also `game:{slug}` of each public game in it (the game page shows its categories); when it is renamed, given a new slug, hidden or shown, or moved, also `category:{slug}` of every category under it (their breadcrumb shows it, and under a hidden category they answer `404`; P4-FE-14); when a public address moved (a new slug; a visible category merged or deleted into another), also `seo` (the redirect, P4-BE-03) |
| Tag created, edited, merged, deleted | `tags`, `tag:{slug}`; when a tag is renamed, hidden, merged or deleted, also `game:{slug}` of each public game with it; when a public address moved (a new slug; a visible tag merged), also `seo` |
| Collection changed (only if it is published before or after the change) | `collections`, `collection:{slug}` (old and new slug), `home`, `navigation` (a menu may link to it, P4-BE-11); a published collection's new slug also `seo` |
| Homepage section changed | `home` |
| Trending or popularity recomputed (`compute-trending`), or a day's plays added (`finalise-daily-statistics`) | `games`, `home`, through `POST /internal/analytics/refresh-rankings`: the API clears its cached reads and queues the website refresh (P7-BE-06) |
| Navigation menu or its items changed (P4-BE-11, `navigation.cache-tags.ts`) | `navigation` |
| CMS page created, published, unpublished, edited, restored, deleted (P4-BE-06, `pages.cache-tags.ts`) | While the public sees the page before or after: `page:{slug}` (old and new slug), `pages`, `navigation`; also `seo` (redirect and sitemap) when it is published, unpublished or deleted, or when a public page changes slug or index switch. A draft changes nothing. The `developer-terms` page appearing or leaving (published, unpublished, deleted, a slug change to or from it) also refreshes `settings`: it opens or closes submissions (`submissionsOpen`, P6-BE-15). A page taken out of the bin (P8-BE-15) refreshes what its delete refreshed, and `seo` (it may take its address back from an automatic redirect) |
| Blog post created, published, unpublished, edited, restored, deleted (P4-BE-08, `blogs.cache-tags.ts`) | While the public sees the post before or after: `blog`, `blog-post:{slug}` (old and new slug), `blog-category:{slug}` (old and new category); also `seo` (redirect and sitemap) when it is published, unpublished or deleted, or when a public post changes slug, index switch or category. A draft changes nothing. A post taken out of the bin (P8-BE-15) refreshes what its delete refreshed, and `seo` |
| Blog category created, edited, deleted | `blog`, `blog-category:{slug}` (old and new slug); a new slug or a delete also `seo` |
| Blog tag or author edited or deleted | `blog` (cards and post pages show them; the website tags every post page with `blog` too) |
| FAQ group or question changed (P4-BE-10, `faqs.cache-tags.ts`) | A global or developer group: `faqs`. A game group: `game:{slug}` while the game is public (`loadGameCacheFacts`), else nothing. A category group: `category:{slug}` while the category is visible, else nothing |
| Ad configuration changed (P5-BE-12, `ads.changes.ts` `tagsForAdsChange`): a placement, unit or campaign | `ads` |
| A provider saved (on/off, public ids, secrets) | `ads`, `settings` (`/v1/settings` reports `adSources`; the `settings` tag also clears the API's `settings:public` read group) |
| The `ads` or `consent` settings group saved, through `/v1/admin/ads/…` or `/v1/admin/settings/…`: the emergency switch, test mode, frequency limits, breaks, consent, `ads.txt` (`settings.cache-tags.ts`) | `settings`, `ads` |
| A game's ads switch (`PUT /v1/admin/games/{gameId}/ads`, through `runGameChange`) | `game:{slug}` while the public sees the game (the public game answer carries `isAdsEnabled`) |
| SEO settings (`settings.cache-tags.ts`) or a redirect (`tagsForRedirectChange` in `seo.cache-tags.ts`) changed | `seo` (the settings save also refreshes `settings`) |
| Per-page SEO override changed (P4-BE-02, `seo.cache-tags.ts`) | The tag of that page while the public sees it (a game's through `runGameChange`); when its index switch changed, also its list (`categories`, `tags`, `collections`) and `seo` (the sitemap); a fixed page's override: `seo` |
| Public settings changed | `settings`; the `general` group also `seo` (P4-FE-14: its site name and tagline fill every page's `seo` title and last-resort description, which the website caches under `seo`); the `player` group also `games` and `home` (the website's game page carries `settings` for its rating); the `games` group also `games` (its player defaults decide how a game without its own runtime configuration plays, P7-BE-10); the `features` group only `settings` (the website hides a switched-off feature from the public settings) |
| Media file's alt text changed (P4-FE-14, `media.cache-tags.ts`) | `game:{slug}` of each public game that shows the file as a screenshot; `blog` and `blog-post:{slug}` of each published post that features it. The title (admins only) changes nothing |

Each module keeps this mapping in one small function in `<module>.cache-tags.ts` (for example
`tagsForCollectionChange(before, after)`), with a unit test, so the list is not rebuilt by hand at every call
site. Games use `common/catalogue/game-cache-tags.ts`: `runGameChange` loads the game's public facts (status,
slug, category, tag and published-collection slugs) inside the transaction before and after the change, and
`tagsForGameChange(before, after, 'listing' | 'page')` compares them, so a refused change or a draft edit
refreshes nothing. The rules are recorded in [BE-0018](./decisions/BE-0018-cache-refresh-rules.md).

## 7. How the refresh reaches the website

```mermaid
sequenceDiagram
    participant S as API service
    participant R as Redis
    participant Q as maintenance queue
    participant W as Worker
    participant N as Website (Next.js)
    S->>S: transaction commits
    S->>R: clear or bump the related Redis cache keys
    S->>Q: add revalidate-web-cache { tags }
    Q->>W: job
    W->>N: POST /internal/revalidate { tags } + secret header
    N-->>W: 200 { refreshed: [...] }
```

- The call goes over the private network to the website's `/internal/revalidate` endpoint, with the shared
  secret `REVALIDATE_SECRET` in the `X-Revalidate-Secret` header and the body `{ tags }`. The contract
  (`REVALIDATE_SECRET_HEADER`, `RevalidateRequestSchema`, `RevalidateResponseSchema`) is in
  `@zappyo/validation`; a `400` lists unknown tags and refreshes nothing. The proxy blocks `/internal/*` from
  the internet.
- It is sent **through a job**, not directly from the request, so it is retried if the website is restarting
  and a failed call is never lost silently. Normal delay is well under a second.
- `cacheInvalidator.invalidate(tags, { requestId })` (`apps/api/src/common/cache/cache-invalidator.ts`) is
  the one function services call, **after** the transaction commits. It does both steps: Redis keys (through
  the `clearCachedReads` hook, P3-BE-08) and the job. It never throws: the change is already saved, so a
  failed enqueue is logged at `error` and the website's time limit heals it.
- Tags are de-duplicated. A tag not in the list in section 5 is dropped and logged at `error`. One job holds at
  most 5,000 tags; the worker sends them to the website 100 at a time.
- `cacheInvalidator.combine(work)` collects every tag added while `work` runs and sends one job at the end
  (also when `work` fails half way). Bulk actions and the scheduled-publish run use it, so they send one job
  with the combined tag list.
- The job (`revalidate-web-cache`, maintenance queue) has 6 attempts with exponential back-off from 2 s. The
  website being down or answering `5xx` is retried; a `4xx` (wrong secret, unknown tag) is not retried. If the
  job fails for good, it is logged at `error`. The website's own time limit on each cached fetch is the safety
  net: stale data heals itself.
- The worker finds the website at `WEB_INTERNAL_URL` with `REVALIDATE_SECRET`. Both are required in
  production; elsewhere, without `WEB_INTERNAL_URL` the job only logs a warning, so the API and worker run
  without the website.
- Scheduled publishing and the trending job use the same function (the API's cache invalidator, which the
  trending job reaches through `POST /internal/analytics/refresh-rankings`), so the website updates without
  anyone clicking.

## 8. HTTP cache headers the API sends

| Response | `Cache-Control` |
|---|---|
| Admin endpoints | `no-store` (the admin route guard sets it on every answer, errors included) |
| Auth and `/v1/me/…` endpoints | `no-store` |
| Public lists and single items: games, a game, related games, tags, a tag, collections, a collection, the homepage, CMS pages, the blog, FAQs, search and suggestions, the redirect lookup | `public, max-age=60` (the website's tagged cache is the main cache) |
| Public settings (`/v1/settings`), the category tree and a category (`/v1/categories`, `/v1/categories/{slug}`), the public SEO settings, the sitemaps, the contact form's settings | `public, max-age=300` |
| Navigation (`GET /v1/navigation`) | `public, max-age=60` (P4-BE-11: a menu links to pages and categories that may be unpublished at any time) |
| `/v1/games/{slug}/play` | `public, max-age=30` |
| `/v1/ads/config`, `/v1/ads/ads-txt` | `public, max-age=60` (the website caches both under `ads`) |
| `POST /v1/games/lookup` (a visitor's own list of slugs), the rating of a game, contact and report forms, the submission routes, previews | `no-store` |
| Analytics ingestion, CSP reports | `no-store` |
| `/internal/…` routes and the health checks | `no-store` |
| Errors | `no-store` |

## 9. Tests

- Each invalidation mapping function has a unit test (`common/catalogue/cache-tag-rules.test.ts`), and so does
  the invalidator (`common/cache/cache-invalidator.test.ts`).
- `common/cache/cache-refresh.integration.test.ts` drives real admin requests and checks the tags of the job
  each one adds: publish, hide, disable, bin, a refused change and a draft edit (no job), a page edit, a slug
  change, a bulk action and the scheduled-publish run (one job each), the manual order, a category rename, a
  tag delete, a collection, a homepage section, settings, and a queue that refuses the job (the request still
  succeeds and the failure is logged).
- The worker's `revalidate-web-cache.integration.test.ts` runs the job on a real queue against a stand-in
  website: `5xx` is retried until it works, a website that is down fails after its attempts with an `error`
  log, and a `400` fails at once.
- `common/cache/cache.integration.test.ts` and `cache.test.ts` cover the helper: groups, versioned keys,
  a slow read that started before a change, other groups left alone, and Redis down.
- `common/cache/cached-reads.integration.test.ts` (P3-BE-08) checks the four cached reads: a second read runs
  no database statement; later pages, filtered lists and full search still read the database; each key has
  its time limit and never holds the search text; publishing, unpublishing, a category rename and a homepage
  section change show at once; a description edit keeps the cached reads; with Redis down every read still
  answers from the database. `cached-reads.test.ts` covers the tag-to-group rule.
- The advertising tests (`modules/advertisements/ads-settings.integration.test.ts`,
  `ads-inventory.integration.test.ts`, P5-BE-12) check that each ad write path queues `ads` (and `settings`
  for a provider, switch, settings, consent or `ads.txt` change), that `test-connection` queues nothing, that
  the public configuration is served from Redis and follows a change at once; `cache-tag-rules.test.ts` covers
  the `ads` and `consent` settings groups and `ads.rules.test.ts` covers `tagsForAdsChange`.
- End to end (P3-PL-02), `tests/e2e/public-site/cache-refresh.spec.ts` changes a game and a category in the
  admin panel and sees the cached website pages follow on their own; scenarios 7 and 11 and the other
  `public-site/` tests cover publish, unpublish, homepage sections, collections and settings.
