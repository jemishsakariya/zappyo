# FE-0012 — Pages render per request; API data is kept in the tagged Next.js data cache

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | The team, at P1-FE-07 (checked with Next.js 16.5.0) |
| **Affects** | `apps/web/app/layout.tsx`, `apps/web/services/api-client.ts`, `apps/web/app/internal/revalidate/route.ts`, [../routing-and-rendering.md](../routing-and-rendering.md) section 1, [../security.md](../security.md) (CSP nonce), [../performance.md](../performance.md) |

## Context

The routing doc asks for "static + on-demand refresh": pages are cheap to serve, and an admin change shows on
the site within seconds. Next.js 16 offers three ways:

1. **Prerendered pages (full route cache) with tagged `fetch`.** The HTML itself is cached. But every page
   is prerendered at `next build`, which then needs the API (and its database) while the Docker image is
   built. And a per-request CSP nonce ([../security.md](../security.md)) needs a per-request render, which
   turns these pages dynamic anyway.
2. **Cache Components (`cacheComponents`, `'use cache'`, `cacheTag`).** The newest model. It changes how
   every component is written (Suspense boundaries around anything per-request), still prerenders a shell
   at build, and needs the same nonce handling.
3. **Per-request pages over tagged data.** Each page renders on request, but every API call it makes is kept
   in the Next.js data cache under its tags (`fetch` with `cache: 'force-cache'` and `next.tags`). A
   render with cached data costs a few milliseconds and no API call.

## Decision

Option 3.

- The root layout calls `await connection()`, so every page renders per request and `next build` never
  calls the API. (The CSP nonce of P1-FE-10 needs this anyway.)
- `services/api-client.ts` caches a server-side `GET` only when the service gives a cache policy:
  `{ tags, revalidateSeconds }`, from `lib/cache-tags.ts`. Tag names follow the routing doc. The safety
  time limit is 1 hour for lists, settings and menus, 1 day for single items (`CACHE_LIFETIME_SECONDS`).
  Without a policy (anything per visitor, any state change) nothing is stored.
- `POST /internal/revalidate` calls `revalidateTag(tag, { expire: 0 })`: the next request for that data
  waits for fresh data instead of getting the old copy once more. (`'max'`, the Next.js default advice,
  serves one more stale answer; we want an admin to see the change on the next page load.)
- Not `force-dynamic` on pages: in Next.js 16 that turns every `fetch` into `no-store` and would switch the
  data cache off.

Checked with a real build and browser test (`apps/web/tests/revalidate.spec.ts`): the build lists every
route as dynamic and makes no API call; after the stored site name changes, the page keeps the old name
until the endpoint refreshes `settings`, then shows the new one on the next load.

## Why

- Builds do not depend on a running API, a database or seed data.
- Works with the nonce-based CSP the security doc requires, without hashes for every inline script.
- Components stay plain server components; no Cache Components rules to learn yet.
- The expensive part (the API call) is cached; rendering a page from cached data is cheap.

## Consequences

- HTML is not cached by Next.js or by the CDN (Next.js sends `private, no-store` for dynamic pages).
  Static files keep long immutable caching. If the TTFB target in [../performance.md](../performance.md)
  is missed, revisit with Cache Components and a nonce-free CSP plan.
- The data cache is per website process (on disk under `.next/cache`). Production runs one `web` container
  (kyp/deployment.md), so one call refreshes everything. Running several website instances needs a shared
  cache handler (Next.js `cacheHandlers`, for example on Redis) first.
- A client component never calls the API while it renders on the server: the browser base URL module
  throws if it does. Data a page needs at first paint comes from a server component.
