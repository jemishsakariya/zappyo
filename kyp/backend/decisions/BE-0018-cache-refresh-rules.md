# BE-0018 — Website cache refresh: before-and-after facts, one shared tag list and a refresh that never fails the request

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-07 (cache invalidator and website refresh) |
| **Affects** | `apps/api/src/common/cache/cache-invalidator.ts`, `apps/api/src/common/catalogue/game-cache-tags.ts`, every module's `*.cache-tags.ts`, `packages/validation/src/web-cache/cache-tags.ts`, `apps/worker/src/common/website.ts`, `apps/worker/src/maintenance/revalidate-web-cache.job.ts`, [../caching.md](../caching.md) sections 6 and 7 |

## Context

The website keeps API answers in its tagged cache. Each admin change must refresh exactly the tags of what the
public sees changing: too few and visitors see stale pages; too many and the website rebuilds pages for
nothing. Open questions: how a service knows which tags a game change touches (a game can move into or out of
public view, be renamed, change category), what happens when the refresh cannot be sent, how bulk actions
avoid one job per game, and where the tag names live now that both the API and the website need them.

## Decision

- **Before-and-after facts for games.** `runGameChange` loads, inside the change's transaction, the game's
  public facts before and after the change: whether it is public, its slug, its category and tag slugs and the
  slugs of the published collections it is in. `tagsForGameChange(before, after, kind)` compares them:
  - not public before nor after → nothing (a draft edit, or a change the service refused);
  - a change of public view, or a `listing` change → `game:{slug}`, `games`, `home`, `categories`, `tags`,
    each `category:`, `tag:` and `collection:` tag of the game before and after, and `collections` when it is
    in one;
  - a `page` change → `game:{slug}` only;
  - a slug change → both game pages and `seo` as well.
  A change is `listing` when it touches what a game card shows or where the game is listed (title, slug,
  short description, categories, tags, featured, devices, game type, integration method, media, status);
  everything else is `page`.
- **Other modules** keep their rule in `<module>.cache-tags.ts` as a pure function. A category change also
  refreshes `games` (cards show the category); renaming, moving, hiding, merging or deleting a category or tag
  also refreshes the pages of its public games. A collection that is not published before or after the change
  refreshes nothing.
- **The invalidator** is called after the commit. It drops tags not in the shared list (and logs at `error`),
  removes duplicates, clears cached reads (P3-BE-08) and adds `revalidate-web-cache` jobs of at most 5,000
  tags. It **never throws**: the change is already saved, so a failure is logged and the website's cache time
  limit heals it.
- **`combine(work)`** gathers every tag added while `work` runs (with AsyncLocalStorage) and sends one job at
  the end, even if `work` fails half way. Bulk actions and the scheduled-publish run use it; a nested
  `combine` joins the outer one.
- **One tag list.** The tag names and builders moved from the website to `@zappyo/validation`
  (`cacheTags`, `isKnownCacheTag`), so the API cannot send a tag the website does not know.
- **The worker** sends 100 tags per call. A network error or `5xx` is retried (6 attempts, exponential from
  2 s); a `4xx` is not. Without `WEB_INTERNAL_URL` (allowed outside production) the job logs a warning, so
  the API and worker run without the website.

## Why

- Comparing facts from the database, not the request body, gives the right tags for every path (bulk, status
  actions, the scheduled run) and refreshes nothing for refused or draft changes.
- Refreshing after the commit, and never failing the request, means a website restart cannot undo or block
  an admin's work.
- One job per bulk action keeps a 500-game action from adding 500 jobs.

## Other options

| Option | Why not |
|---|---|
| Build the tags from the request body | Misses what the change did (a status action changes listings without naming them) and refreshes on refused changes. |
| Refresh `games`, `home` and every list on any change | Every typo fix on a description would rebuild the homepage and every list. |
| Call the website from the request | A restarting website would slow or fail admin requests, and a lost call would never be retried. |
| Throw when the job cannot be queued | The data is already saved; failing the request would make the admin repeat a change that worked. |
| Keep the tag names in the website only | The API could send a misspelt tag; the website would refuse the whole call. |

## Consequences

- Every new module that changes public data adds a `*.cache-tags.ts` and calls the invalidator; the
  integration test `cache-refresh.integration.test.ts` shows the pattern.
- P3-BE-08 plugs Redis cache clearing into the invalidator's `clearCachedReads` hook.
- The website's 60-second limit on game pages can go back to the item limit once P3-PL-02 has checked the
  refresh end to end in the browser tests.
- Phase 4 (pages, blog, SEO), Phase 5 (ads) and Phase 7 (trending) add their rules the same way.
