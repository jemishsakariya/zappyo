# AD-0007 — Use TanStack Query for server state in the admin panel

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `apps/admin/services/query-client.ts`, every `features/*/api/*.queries.ts`, [../../tech-stack.md](../../tech-stack.md) |

## Context

Admin data screens run in the browser and load their data from the API
([AD-0002](./AD-0002-client-rendered-screens-behind-a-server-guard.md)). They need caching, refetching after
a change, loading and error states, and polling for build status. The tech stack sheet lists TanStack Table,
React Hook Form, Recharts and dnd-kit for the admin panel, but does not name a library for loading and
caching server data.

**This adds a library that is not on the sheet. The owner confirmed it on 2026-12-04.**

## Decision

Use **TanStack Query** in `apps/admin` for all server state: reads, writes, cache invalidation and polling.

- It is used **only in the admin app**. The public site keeps using Next.js server rendering and caching.
- Feature code never calls it directly from components. Each feature exposes hooks from its
  `*.queries.ts` file (`useGames`, `useUpdateGame`).
- Query keys are built by one small factory per feature.
- Build status polling uses its refetch interval, stopping at a final status.
- When this is accepted, add it to [../../tech-stack.md](../../tech-stack.md).

## Why

1. **It solves the exact problems the admin panel has:** caching, de-duplicated requests, refetch after
   mutation, retry, polling, loading and error flags.
2. **Same family as TanStack Table**, which is already on the sheet, so the styles of the two fit together.
3. **Less custom code.** Writing our own cache and polling would be more code, more bugs and harder to read.
4. **Widely used and actively maintained**, with good TypeScript types.
5. **Small blast radius.** It is hidden behind feature hooks, so it could be replaced without touching screens.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| TanStack Query | Mature; covers caching, mutations and polling; typed | One more dependency |
| SWR | Small and simple | Weaker mutation and invalidation tools for a write-heavy admin panel |
| Hand-written hooks with `fetch` and `useEffect` | No dependency | Re-inventing caching, de-duplication and polling; easy to get wrong |
| Server components + Server Actions only | No client cache | Rejected in AD-0002 for interactive screens |

## Consequences

- One provider is added in the root layout.
- Defaults are set once: sensible stale time, retry only for safe reads, no retry for writes, refetch when
  the window regains focus.
- The cache is cleared on sign-out.
- Developers must learn query keys and invalidation. The feature-key factory pattern keeps that simple.

## When to revisit

If the owner prefers not to add a library, fall back to hand-written hooks behind the same `*.queries.ts`
interface. Screens would not need to change.
