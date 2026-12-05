# FE-0010 — A `--danger` token for errors

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | The team, while building the base components (P1-FE-05) |
| **Amends** | [FE-0001](./FE-0001-prototype-is-the-visual-source-of-truth.md): adds a token the prototype does not have |
| **Affects** | `packages/ui/src/tokens/tokens.css`, `theme.css`, [../ui-ux-design-system.md](../ui-ux-design-system.md) section 3.1, `Input`, `Textarea`, `Select`, `ErrorState` |

## Context

The design system says a field with an error shows "a 1px border in the error colour and a 13px message
below", and the admin panel's status tones include `danger`. But no token holds an error colour: the
prototype has no forms. Writing a raw red in a component is forbidden by the `no-raw-colors` lint rule and
would not change with the theme.

## Decision

Add one base token, `--danger` (Tailwind: `text-danger`, `border-danger`), with a value per theme. Red
hue, chosen so error text passes WCAG AA on the page, a surface and a raised surface:

| Theme | Value | On `--bg` | On `--surf` | On `--surf2` |
|---|---|---|---|---|
| Dark | `oklch(0.7 0.18 25)` | 6.6:1 | 6.1:1 | 5.3:1 |
| Light | `oklch(0.52 0.19 27)` | 5.6:1 | 6.0:1 | 5.1:1 |

`packages/ui/src/tokens/tokens.test.ts` checks the three pairs in both themes and compares the values with
the design system's table.

## Why

- A colour that only carries meaning belongs in the tokens like every other colour, so both themes work.
- Red is the expected meaning for "this went wrong"; hue 25–27 sits away from the brand orange (47), so an
  error never looks like the Play button.
- Colour is never the only signal: the message text and, where shown, an icon say what is wrong.

## Consequences

- Components use `text-danger` / `border-danger` for errors and nothing else. Since
  [FE-0014](./FE-0014-danger-button-for-destructive-confirms.md) also `bg-danger` for the confirm button of
  a destructive action.
- The admin panel's other tones (`info`, `success`, `warning`) are added the same way when the admin
  status badge is built, each with its own contrast test. Done at P1-AD-14: the values are in the design
  system's table 3.1, and each passes AA on `--bg`, `--surf` and `--surf2` in both themes.
