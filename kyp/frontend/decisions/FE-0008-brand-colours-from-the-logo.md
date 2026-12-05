# FE-0008 — The theme colours come from the Zappyo logo: purple, yellow, orange

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | Owner (colours follow the logo); the team chose the exact token values and checked their contrast |
| **Amends** | [FE-0001](./FE-0001-prototype-is-the-visual-source-of-truth.md) for colour values only. Layout, spacing, type, components and wording still come from the prototype |
| **Affects** | `packages/ui` tokens, every screen of the public site and the admin panel; [../ui-ux-design-system.md](../ui-ux-design-system.md) section 3 |

## Context

On 2026-12-05 the owner replaced the first logo with a new one: a white "Z" and "Zappyo" with a dark purple
and a yellow-to-orange outline, on purple. The owner asked for the project's theme colours to follow this
logo: **purple, yellow and orange**.

The prototype already used the same three hues (purple accent at hue 300, orange call-to-action at hue 50,
yellow highlight at hue 92), so this is a re-tune of values, not a new design.

## Decision

1. The colour tokens take their values from the logo. Measured from the logo files:

   | Logo colour | Hex | oklch | Becomes |
   |---|---|---|---|
   | Purple (icon background) | `#6214B7` | `oklch(0.43 0.22 297)` | `--acc` and `--accFill` in the light theme; the hue of every purple token |
   | Deep purple (outline) | `#2C024E` | `oklch(0.24 0.12 302)` | `--onWarm`: text on orange and yellow |
   | Yellow | `#FCC403` | `oklch(0.86 0.17 90)` | `--acc3`: highlights (TOP badge, "Game of the week") |
   | Orange | `#FC6902` / `#F97A00` | `oklch(0.70 0.19 47)` | `--acc2`: the warm call-to-action (Play button, HOT badge) |

2. The dark theme's backgrounds, surfaces and lines move from the prototype's navy (hue 265) to the logo's
   purple (hue 300), with the same lightness as the prototype, so contrast stays the same or improves.
3. **One new token, `--accFill`**, for accent backgrounds that carry white text (the Accent button, the
   active like button, the admin's solid Active tag). `--acc` stays for accent text and small marks (links,
   hearts, progress, active marks). In the dark theme no single purple can be both readable as text on the
   dark page and dark enough under white text, so they are two tokens. In the light theme both are the
   logo's own purple.
4. The logo's gradients stay inside the logo. The interface uses flat colours (design principle 2).
5. Category colours are not brand colours and do not change.

## Contrast checked (WCAG ratio, 4.5 needed for body text)

| Pair | Dark | Light |
|---|---|---|
| `--ink` on `--bg` | 17.6 | 15.7 |
| `--mute` on `--surf2` (the weakest text pair) | 7.1 | 5.1 |
| `--acc` (text) on `--surf2` | 5.3 | 7.7 |
| White on `--accFill` | 5.6 | 9.2 |
| `--onWarm` on `--acc2` (Play button) | 6.0 | 6.0 |
| `--onWarm` on `--acc3` (TOP badge) | 11.2 | 11.2 |

The prototype's own dark accent gave white text only 3.4:1; the new `--accFill` fixes that. These pairs
become unit tests in Phase 1 (P1-FE token step: "token values and contrast").

## Why

- The owner's request: the site should look like the logo.
- Same hues as the prototype, so the layout and the prototype screenshots stay valid.
- Every text pair passes WCAG AA in both themes, which the prototype's dark accent did not.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Re-tune the prototype tokens to the logo, add `--accFill` (chosen) | Looks like the logo; accessible; one small addition | One more token to learn |
| Keep the prototype values | No work | Does not match the new logo, which the owner asked for |
| Use the logo's purple for `--acc` in both themes | One token | Purple text on the dark page would be about 2:1 — unreadable |
| Gradients like the logo on buttons and headers | Very close to the logo | Noisy, harder to read, against design principle 2 |

## Consequences

- [../ui-ux-design-system.md](../ui-ux-design-system.md) section 3 lists the new values; the prototype's
  original values are kept below for reference.
- The Accent button and the active like button use `bg-acc-fill`.
- An alternative accent chosen in admin settings changes `--acc`, `--accHi` and `--accFill` only; orange and
  yellow stay, because they are part of the logo.

### The prototype's original values, for reference

| Token | Dark | Light |
|---|---|---|
| `--bg` / `--surf` / `--surf2` / `--line` | `oklch(0.17 0.02 265)` / `0.22 0.025 265` / `0.27 0.025 265` / `0.31 0.025 265` | `oklch(0.965 0.012 255)` / `0.995 0.003 255` / `0.94 0.012 255` / `0.9 0.012 260` |
| `--ink` / `--mute` | `oklch(0.96 0.008 255)` / `0.74 0.02 260` | `oklch(0.22 0.03 265)` / `0.5 0.02 265` |
| `--acc` / `--accHi` | `oklch(0.66 0.2 300)` / same | `oklch(0.52 0.22 300)` / `0.45 0.22 300` |
| `--acc2` / `--acc3` / `--onWarm` | `oklch(0.72 0.18 50)` / `0.87 0.16 92` / `0.22 0.05 300` | same |

## When to revisit

If the owner changes the logo again, or an accessibility check finds a pair below 4.5:1.
