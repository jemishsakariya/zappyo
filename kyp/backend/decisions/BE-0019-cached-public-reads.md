# BE-0019 — Cached public reads: four measured reads, version-counter groups, cleared by the website's tags

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-08 (Redis caching of hot reads) |
| **Affects** | `apps/api/src/common/cache/cache.ts`, `apps/api/src/common/cache/cached-reads.ts`, `app.ts` (the invalidator's `clearCachedReads`), the public services of `homepage`, `categories`, `games` and `search`, `apps/api/test/helpers/cached-reads.ts`, [../caching.md](../caching.md) section 4 |

## Context

The plan asks to cache the homepage, the category tree, the first pages of the lists and the suggestions in
Redis, "only after measuring", with version counters for groups. The website already caches most public
pages by tag, so the Redis cache matters when the website's cache is empty (after a refresh every page asks
again at once) and for the reads the browser makes itself (suggestions). Open questions: which reads earn a
cache, which list pages, how a change clears them, and how to keep the rule in step with the website's.

## Decision

- **Measured first**, with 300 public games on a local database: `GET /v1/homepage` 14 statements (about
  16 ms), `GET /v1/search/suggestions` 8 (about 12 ms), the first page of a game list 6 (about 7 ms),
  `GET /v1/categories` 2 (about 3 ms; its counts grow with the catalogue and the tree is on every page).
- **Four reads are cached**, all in groups: the resolved homepage (5 minutes), the visible category tree with
  its counts (10 minutes; `listTree` and the homepage both use it), the first page of each **unfiltered**
  list by order and page size (5 minutes; later pages and filtered lists change too often and are many), and
  the suggestions by a SHA-256 of the text (2 minutes; the key never holds the text).
- **Groups with version counters** in `createCache`: `getOrLoad(name, { ttlSeconds, schema, group }, load)`
  reads `cache:version:{group}` and uses `cache:{name}:v{n}`; `invalidateGroups(groups)` raises the versions.
  Old keys expire. A read that started before a change stores its value under the old version, so readers
  never get it back.
- **Cleared by the website's tags.** The cache invalidator (BE-0018) passes every change's tags to
  `cachedReadGroupsFor`: `home` → homepage, `categories` → tree, `games` → game lists and suggestions. There
  is no second list of "what clears what" to keep in step.
- **Suggestions are cleared too** (the old plan said "expires only"), so an unpublished game does not stay in
  the suggestions for two minutes.
- **Redis down** changes nothing for visitors: the read goes to the database and a warning is logged.
- Tests that change public data straight in the database call `forgetCachedReads` (test helper).

## Why

- Measuring kept out reads that the database answers quickly and the website caches anyway (single game,
  category, tag and collection pages).
- Version counters clear a whole group in one command without scanning keys, and close the race where a slow
  read puts old data back after a change.
- Using the website's tags means one rule decides what a change refreshes, for both caches.

## Other options

| Option | Why not |
|---|---|
| Delete single keys on change | A slow read can put the old value back right after the delete; groups of keys need a scan. |
| Cache every list page and filter | Many keys for little gain; the website caches those pages by tag. |
| Keep the suggestions until they expire | An unpublished game would be suggested and then answer `404`. |
| A second map from changes to Redis keys | Two rules to keep in step; the website's tags already say what changed. |
| No Redis cache, the website's cache only | The homepage's 14 statements would run for every refresh and every direct API reader. |

## Consequences

- A new cached read adds an entry to `CACHED_READS` and, if a new tag decides when it is stale, a line to
  `cachedReadGroupsFor`, with a test in `cached-reads.integration.test.ts`.
- Phase 7's trending job must go through the cache invalidator (tags `games`, `home`) so both caches follow.
- A change made outside the API (a manual fix in the database) shows within the time limits above.
