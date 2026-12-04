# FE-0006 — URL state first; no global state library

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `apps/web`, [conventions.md](../conventions.md) |

## Context

The prototype keeps everything in one in-memory state object: the current view, the selected category, the
sort order, the search text. Refreshing the page loses it, links cannot be shared, and search engines see
one page. The real site must have a real URL for every view and SEO-friendly pagination. We also want code
that any person can follow, which means few moving parts.

## Decision

State lives in the simplest place that works, in this order: the URL, server data, local component state,
the device (`localStorage`). The website does not use a global client state library (Redux, Zustand, Jotai
or similar) and does not use a client-side data-fetching cache library.

Rules that follow:

1. Page number, sort order, search text and filters are query parameters. Controls that change them are
   links or forms, so they work without JavaScript.
2. Data is fetched in server components through the service layer.
3. Device data shared between islands (favorites, recently played, theme, sidebar state) is exposed by a
   small hook built on `useSyncExternalStore` over a typed storage module.
4. The player keeps its own state machine inside the player component.
5. Adding a state or data library needs a new decision record that says what problem it solves.

## Why

- Shareable, bookmarkable, crawlable pages come for free when state is in the URL.
- Back and forward buttons work without extra code.
- Less JavaScript in the browser.
- Fewer concepts to learn; easier to read and to test.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| URL + server data + small hooks (chosen) | Simple; SEO-friendly; small bundle | Islands that share device data need a careful small hook |
| A global store | One place for everything | Duplicates what the URL and server already hold; more JavaScript; easy to misuse |
| A client data cache library for all fetching | Nice loading/refetch handling | Moves rendering to the client; conflicts with server components by default |

## Consequences

- Sorting or paging causes a navigation, which is what we want for SEO.
- Forms that mutate data (votes, favorites sync, reports) handle their own pending and error state.
- If the admin panel needs richer client state, that is its own decision in the admin panel folder.

## When to revisit

If the site gains highly interactive, long-lived client features (live multiplayer lobbies, chat) where
many islands share fast-changing state.
