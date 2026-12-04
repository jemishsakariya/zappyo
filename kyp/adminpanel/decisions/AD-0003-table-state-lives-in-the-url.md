# AD-0003 — Table state (page, sort, filters, search) lives in the URL

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `apps/admin/components/data-table`, `apps/admin/hooks`, every list screen |

## Context

Almost every admin section starts with a table: games, tags, submissions, redirects, audit log. Each table
has a page number, page size, sort order, filters and a search box. This state must be kept somewhere.

Admins often do this: filter the games list, open a game, edit it, press Back. They expect to return to the
same filtered page. They also share links with each other ("look at these failed builds").

## Decision

The state of every list screen lives in the **URL query string**, using the same parameter names as the API
list rules in [../../api-design.md](../../api-design.md):

```text
/games?page=2&pageSize=24&sort=-updatedAt&status=PUBLISHED&categoryId=…&q=racing
```

- One hook, `useUrlTableState(schema)`, reads and writes it. Feature code never touches `searchParams` directly.
- The query string is validated with the list endpoint's Zod schema. Unknown or invalid values fall back to
  defaults instead of breaking the screen.
- Changing a filter or the search text resets `page` to 1.
- Default values are left out of the URL to keep links short.
- Row selection and open menus are **not** in the URL. They are short-lived UI state.

## Why

1. **Back and Forward work** the way admins expect.
2. **Links are shareable** and can be bookmarked ("Needs review" submissions).
3. **One source of truth.** The same validated object goes to the URL, the query cache key and the API call.
4. **Refresh-safe.** Reloading the page keeps the view.
5. **Same pattern everywhere**, so every list behaves the same.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| URL query string | Back button, shareable, refresh-safe, one source of truth | Needs a small sync hook; URLs get longer |
| Component state | Simplest to write | Lost on navigation and refresh; not shareable |
| Browser storage per table | Remembers the last view | Not shareable; surprising stale filters; two sources of truth |

## Consequences

- Search input must be debounced so the URL does not change on every key press.
- Filter changes replace the history entry; page changes push a new one. This keeps Back useful without
  filling the history with half-typed searches.
- The parameter names are fixed by the API rules. Changing an API list parameter means changing the URL
  shape too, in the same pull request.

## When to revisit

If a table needs state too large or too private for a URL (for example a long list of selected ids). That
case gets its own short-lived state, by a new record if it becomes common.
