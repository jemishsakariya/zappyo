# FE-0013 — A page decides "not found" before it streams; no route-level `loading.tsx` where a page can 404

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | The team, at P1-FE-12 (checked with Next.js 16.5.0) |
| **Affects** | Every page under `apps/web/app/`, `apps/web/components/page-skeleton.tsx`, [../routing-and-rendering.md](../routing-and-rendering.md) section 6, [../conventions.md](../conventions.md) section 7, [../seo.md](../seo.md) |

## Context

The plan asked for a route-level `loading.tsx` pattern with skeletons. In Next.js 16 a `loading.tsx`
wraps the page in a Suspense boundary, and showing its fallback **starts the response**: the headers, with
status `200`, are sent at once. If the page then calls `notFound()`, Next.js can only stream the 404 page
with a `noindex` tag under status `200` (a "soft 404"; Next.js docs, `loading.js` → Status codes).

Our routing and SEO rules need a **real `404` status** for a missing game, category, tag or page and for a
page number beyond the last page (routing-and-rendering.md section 6), and almost every page can be missing.

## Decision

- No `loading.tsx` in a segment whose page can call `notFound()` (in practice: none at all, unless a page
  can never be missing).
- A page first loads what decides whether it exists (the game, the category, the page of the list) and
  calls `notFound()` before anything streams. Our API calls come from the tagged data cache (FE-0012), so
  this wait is usually a few milliseconds.
- Slow blocks that cannot decide "not found" (related games, "More like this", popular strips) are wrapped
  in `<Suspense fallback={…}>` inside the page, with a skeleton of the same size. `GridSkeleton` in
  `apps/web/components/page-skeleton.tsx` is the shared fallback for game grids. (2026-12-18: no page
  ever used it, so it was removed in P8-PL-14; `GameGridSkeleton` in `features/catalog` is the skeleton of
  a game grid.)
- Errors behave the same way: a failure before streaming gives the error page with status `500`.

## Consequences

- Missing content always answers `404`, which search engines and analytics can trust. Tested in
  `tests/system-pages.spec.ts`.
- There is no instant full-page skeleton on navigation; the previous page stays until the next one's main
  data is ready, and its secondary blocks stream in after. With cached data this is not noticeable.
- If Cache Components are ever adopted, this rule needs a new look: there a prerendered shell is sent before
  request-time checks run.
