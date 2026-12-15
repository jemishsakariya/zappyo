# Caching

What the backend caches, how keys are named, how long things live, and how the website learns that data
changed.

> **Status:** Redis helpers built (P1-BE-09): `apps/api/src/common/cache/redis.ts` (client and key builder) and
> `cache.ts` (`getOrLoad(name, { ttlSeconds, schema }, load)` and `invalidate(names)`). Nothing is cached yet;
> section 4 lists what each later phase adds. The website refresh flow is built in Phase 3.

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
| `rl` | `zappyo:prod:rl:login:ip:{ipHash}` | Rate-limit counter |
| `lock` | `zappyo:prod:lock:login:{accountId}` | Lockout marker |
| `idem` | `zappyo:prod:idem:{scope}:{key}` | Stored response for an idempotency key |
| `cache` | `zappyo:prod:cache:homepage` | A cached query result |
| `origin` | `zappyo:prod:origin:{gameKey}` | Game-origin gate and headers |
| `analytics` | `zappyo:prod:analytics:buffer` | Event buffer list |
| `bull` | `zappyo:prod:bull:…` | BullMQ's own keys (prefix set in config) |

`{env}` keeps development, test and production apart even on a shared Redis.

The last accepted two-factor step is **not** in Redis: it is `admin_users.totp_last_used_step`, claimed
with a conditional update, so a Redis flush can never allow a code to be used twice. Tests add one more segment after
`{env}` (`zappyo:test:{fileScope}:…`) so test files never share keys.

The client never queues commands while Redis is down: each command fails at once, so the caller falls back
(rule 4). It keeps reconnecting in the background and logs at most one warning every 10 seconds.

## 4. What is cached in Redis

| What | Key | TTL | Thrown away when |
|---|---|---|---|
| Admin session + permission set | `sess:admin:{tokenHash}` | 60 seconds | Logout, revocation, password change, role or permission change, account disabled |
| Player session | `sess:player:{tokenHash}` | 5 minutes | Logout, revocation, password change, account deleted |
| Public settings | `cache:settings:public` | 10 minutes | Any settings group is saved (built: P1-BE-21) |
| Navigation menus | `cache:navigation` | 10 minutes | A menu or item changes |
| Homepage sections with games | `cache:homepage` | 5 minutes | A section changes; a game in it is published, unpublished or edited; trending is recomputed |
| Category tree with counts | `cache:categories` | 10 minutes | A category changes; a game is published, unpublished or re-categorised |
| Trending and popular lists (first pages) | `cache:games:list:{kind}:{page}` | 5 minutes | `compute-trending` finishes; a game is published or unpublished |
| Public ad config | `cache:ads:config:{pageType}:{device}` | 5 minutes | Any ad provider, placement, unit, campaign or ad setting changes |
| SEO settings and robots rules | `cache:seo` | 10 minutes | SEO settings or redirects change |
| Redirect lookup | `cache:redirect:{pathHash}` | 10 minutes (misses too) | Any redirect changes (the whole group is cleared) |
| Game-origin gate and headers | `cache:game-origin:{gameKey}` | 10 seconds (the proxy keeps the answer 5 seconds more) | Built (P2-BE-19, P2-BE-21): after every status change, disable or enable, delete or restore, saved runtime configuration, and build activation |
| Search suggestions | `cache:search:suggest:{queryHash}` | 2 minutes | Expires only |
| Idempotency results | `idem:{scope}:{key}` | 24 hours | Expires only |

Not cached in Redis: single game pages, category pages, blog posts and CMS pages. The website caches those by
tag, and the database answers them quickly with the right indexes.

Groups of keys (for example all `cache:games:list:*`) are cleared with a **version counter**, not by scanning
keys: the key includes `v{n}`, and invalidation increases `n`. Old keys simply expire.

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
| `faqs` | Global FAQ |
| `ads` | Ad providers and placements |
| `seo` | SEO defaults, robots rules, redirects, verification codes |

If a tag is added, renamed or removed, change it here and in the frontend doc in the same commit.

## 6. Which action refreshes which tags

| Action | Tags |
|---|---|
| Game published, unpublished, archived, disabled, deleted, restored | `game:{slug}`, `games`, `home`, `categories`, `category:{slug}` for each of its categories, `tag:{slug}` for each of its tags, `collection:{slug}` for each collection it is in |
| Published game edited (content, media, SEO, FAQs) | `game:{slug}`; plus `games` and `home` if the title, thumbnail or badge data changed |
| Game slug changed | Old and new `game:{slug}`, `games`, `home`, `seo` |
| Active build changed (new version or rollback) | `game:{slug}` |
| Runtime config saved | `game:{slug}` |
| Category created, edited, reordered, merged, deleted | `categories`, `category:{slug}`, `home`, `navigation` |
| Tag created, edited, merged, deleted | `tags`, `tag:{slug}` |
| Collection changed | `collections`, `collection:{slug}`, `home` |
| Homepage section changed | `home` |
| Trending or popularity recomputed | `games`, `home` |
| Navigation changed | `navigation` |
| CMS page published, unpublished, edited | `page:{slug}`, `pages`, `navigation` |
| Blog post published, unpublished, edited | `blog-post:{slug}`, `blog` |
| FAQ changed | `faqs`; or `game:{slug}` / `category:{slug}` for scoped FAQs |
| Ad configuration changed | `ads` |
| SEO settings or a redirect changed | `seo` |
| Per-page SEO override changed | The tag of that page |
| Public settings changed | `settings` |

Each service keeps this mapping in one small function per module (for example `tagsForGameChange(game)`),
with a unit test, so the list is not rebuilt by hand at every call site.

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
- `cacheInvalidator.invalidate(tags)` is the one function services call. It does both steps: Redis keys and
  the job.
- Tags are de-duplicated. Bulk actions send one job with the combined tag list.
- If the job fails after all retries, it is logged at `error`. The website's own time limit on each cached
  fetch is the safety net: stale data heals itself.
- Scheduled publishing and the trending job use the same function, so the website updates without anyone
  clicking.

## 8. HTTP cache headers the API sends

| Response | `Cache-Control` |
|---|---|
| Admin endpoints | `no-store` (the admin route guard sets it on every answer, errors included) |
| Auth and `/v1/me/…` endpoints | `no-store` |
| Public lists and single items, search and suggestions | `public, max-age=60` (the website's tagged cache is the main cache) |
| Public settings, navigation, categories | `public, max-age=300` |
| `/v1/games/{slug}/play` | `public, max-age=30` |
| `/v1/ads/config` | `public, max-age=60` |
| Analytics ingestion | `no-store` |
| Errors | `no-store` |

## 9. Tests

- Each invalidation mapping function has a unit test.
- An integration test publishes a game and checks: the Redis keys are gone and a `revalidate-web-cache` job
  with the right tags was added.
- An integration test stops Redis and checks that public reads still answer from the database.
