# AD-0011 — The build preview is always a page loaded in full, with its own frame policy

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-12 |
| **Decided by** | Team (P2-AD-19) |
| **Affects** | `apps/admin/proxy.ts`, `apps/admin/lib/security-headers.ts`, `apps/admin/lib/routes.ts`, `apps/admin/hooks/use-full-page-load.ts`, `apps/admin/components/data-table/row-actions-menu.tsx`, `features/game-builds`, [../security.md](../security.md), [AD-0006](./AD-0006-untrusted-game-preview-on-the-game-domain.md) |

## Context

Every admin screen has `frame-src 'none'`. The private preview
([AD-0006](./AD-0006-untrusted-game-preview-on-the-game-domain.md)) must frame the game hosts, and
[../security.md](../security.md) section 8 says it is the only screen that may.

`proxy.ts` sets the Content Security Policy on each page response, so it can give the preview path its own
`frame-src`. But a policy belongs to the document the browser loaded, not to the address it shows now. The
panel is a Next.js app: a `<Link>` or Back after a route change swaps the page inside the same document, which
keeps the policy of the page first loaded (`frame-src 'none'`). The frame is then refused, with no error the
admin can understand.

The plan's source `preview-*.{GAME_DOMAIN}` is not valid CSP: a wildcard may only stand for whole labels at
the start of a host.

## Decision

- The preview path (`isBuildPreviewPath`) gets `frame-src {GAME_DOMAIN_PROTOCOL}://*.{GAME_DOMAIN}`; every
  other path keeps `'none'`. `GAME_DOMAIN` and `GAME_DOMAIN_PROTOCOL` join the admin configuration.
- Every link to the preview is a plain `<a>` (the card's Preview link; the row menu's `fullPageLoad` option).
- The screen checks that it is the document the browser loaded (`useFullPageLoad`: the navigation entry's
  path equals the current path). If not, it loads the address again in full and frames nothing until then
  ("Opening the preview…").

## Why

- The policy stays per route and is set in one place, `proxy.ts`, as for every other screen.
- Plain links cover the usual ways in. The guard covers the rest (Back, Forward, a link someone adds later)
  without each caller having to know.
- `*.{GAME_DOMAIN}` also allows the published game hosts, which hold only published builds. The game's
  documents allow framing only by the admin origin (`frame-ancestors`), and preview files need the token.

## Options we considered

| Option | Why not chosen |
|---|---|
| Allow the game hosts in `frame-src` on every admin page | Breaks the "only the preview may frame" rule; one mistake elsewhere would frame a game in the panel |
| Disable client-side routing panel-wide | Every screen would load in full; slower, and loses the shell's state for one screen's sake |
| List each game's preview host in the policy | The policy is set before the page knows the game; a per-request lookup in `proxy.ts` for no gain over `frame-ancestors` |

## Consequences

- A new link to the preview must be a plain `<a>`; the guard still catches one that is not, at the cost of
  a second load.
- The preview screen renders "Opening the preview…" on the server and for a moment after hydration.
- The browser tests check the policy of the preview and of the build page, and that Back after the
  breadcrumb reloads the preview in full.
- The submission preview (`/submissions/[submissionId]/preview`, P6-AD-03, decision 0028) follows the same
  rule: `isPreviewPath` names both routes, the link to it is a plain `<a>`, and it shows "Opening the
  preview…" until the page was loaded in full. `tests/submissions.spec.ts` checks both policies.

## When to revisit

If Next.js lets a route force a full document load, or if CSP gains a way to allow a host pattern such as
`preview-*`.
