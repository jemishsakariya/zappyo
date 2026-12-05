# FE-0014 — A `danger` button for the confirm of a destructive action

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | The team, at P1-AD-13 |
| **Affects** | `packages/ui/src/components/button.tsx`, [../ui-ux-design-system.md](../ui-ux-design-system.md) section 7.3, the admin `ConfirmDialog` ([../../adminpanel/conventions.md](../../adminpanel/conventions.md) section 4) |

## Context

The admin conventions say "dangerous confirms use the danger style": the button that deletes, hides or
disables must look different from an ordinary action. `Button` had four looks (solid, soft, accent, warm),
none of them for danger, and [FE-0010](./FE-0010-danger-colour-for-errors.md) said `--danger` is used
"for errors and nothing else".

## Decision

Add a fifth `Button` look, `danger`: `bg-danger text-bg`, weight 700, no border, like the others. It is
used only for the confirm button of a destructive action (the admin `ConfirmDialog` with
`tone="danger"`). The text uses the page colour, so its contrast is the same pair FE-0010 already tests
(`--danger` on `--bg`: 6.6:1 dark, 5.6:1 light). White text would fail in the dark theme.

## Why

- A destructive confirm needs a look that says "careful" before it is clicked; red is that meaning, and
  the token already exists in both themes.
- No new colour: the pair is the one FE-0010 checks, so contrast is covered by its test.

## Consequences

- FE-0010's rule becomes: `--danger` is for errors and for the confirm of a destructive action.
- The website does not use the `danger` look today.
