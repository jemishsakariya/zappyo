# FE-0009 — The alternative accents are re-tuned so every text pair passes WCAG AA

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | The team, while writing the token tests (P1-FE-03) |
| **Amends** | [FE-0001](./FE-0001-prototype-is-the-visual-source-of-truth.md) for the four alternative accent values only |
| **Affects** | `packages/ui/src/tokens/tokens.css`, [../ui-ux-design-system.md](../ui-ux-design-system.md) section 3.3 |

## Context

The prototype offers four accents besides purple (coral, blue, violet, green), for an accent setting admins
get later. The design system says an accent must give readable text and white text on its fill. The
token test of P1-FE-03 measured the prototype's values: as accent text they reach only 3.1–4.3:1 on the
light theme's raised surface and 3.3–4.2:1 on the dark one, and white on them 3.7–4.7:1. That fails
WCAG AA (4.5:1). The default purple (FE-0008) already passes.

## Decision

Keep each accent's hue and chroma and change only its lightness, so it passes AA with a small margin in both
themes. Each accent also gets its own `--accFill`, as purple has.

| Accent | `--acc` light | `--accHi` light | `--acc` / `--accHi` dark | `--accFill` |
|---|---|---|---|---|
| Coral | `oklch(0.54 0.19 30)` | `oklch(0.48 0.19 30)` | `oklch(0.68 0.19 30)` | `oklch(0.56 0.19 30)` |
| Blue | `oklch(0.5 0.18 255)` | `oklch(0.44 0.18 255)` | `oklch(0.66 0.18 255)` | `oklch(0.54 0.18 255)` |
| Violet | `oklch(0.52 0.2 295)` | `oklch(0.46 0.2 295)` | `oklch(0.68 0.2 295)` | `oklch(0.56 0.2 295)` |
| Green | `oklch(0.48 0.15 155)` | `oklch(0.42 0.15 155)` | `oklch(0.64 0.15 155)` | `oklch(0.52 0.15 155)` |

Measured: accent text 4.65–5.1:1 on the light raised surface and about 4.9:1 on the dark one; white on the
fill 5.0–5.1:1. A unit test (`packages/ui/src/tokens/tokens.test.ts`) checks every accent on `--bg`,
`--surf` and `--surf2` in both themes.

## Why

- Accessibility is a design principle (ui-ux-design-system.md section 1, principle 6), and the design
  system already requires 4.5:1 for every accent.
- Same hues, so each accent still looks like the prototype's choice.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Re-tune lightness, keep hue and chroma (chosen) | Passes AA; looks like the prototype | Slightly darker (light) or lighter (dark) than the prototype |
| Keep the prototype values | Exact prototype | Fails AA; the design system forbids it |
| Drop the alternative accents | Less to maintain | The spec asks for selectable theme settings |

## Consequences

- The accent table in the design system shows the new values.
- The admin accent setting (a later phase) offers these five accents; it sets `data-accent` on `<html>`.
  Not built yet (checked 2026-12-17): the tokens exist, but there is no accent setting and nothing sets
  `data-accent`.
- **Note (2026-12-19):** the setting is now built: `accent` in the `general` settings group (P8-BE-16),
  the **Accent colour** choice in the admin panel's General settings (P8-AD-14), and `data-accent` on
  `<html>` from the public settings, none for purple (P8-FE-11). The values in this decision are unchanged.

## When to revisit

If an accent is added or a base token changes: the token test fails when a pair drops below 4.5:1.
