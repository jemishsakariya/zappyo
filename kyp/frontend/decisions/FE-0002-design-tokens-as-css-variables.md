# FE-0002 — Design tokens are CSS variables exposed through the Tailwind v4 theme

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `packages/ui`, `apps/web`, `apps/admin`, [ui-ux-design-system.md](../ui-ux-design-system.md) |

## Context

The prototype defines its colours as CSS variables (`--bg`, `--surf`, `--surf2`, `--line`, `--ink`,
`--mute`, `--acc`, `--accHi`, `--acc2`, `--acc3`, `--onWarm`) and has two sets of values, dark and light.
The spec asks for dark and light themes, a reusable design system, and some theme settings that admins can
change (for example the accent). The tech stack is Tailwind CSS v4 with shadcn/ui.

## Decision

All design tokens are CSS variables defined once in `packages/ui`. They are exposed to Tailwind v4 through
`@theme`, using the same short names as the prototype. Components use only the Tailwind classes that come
from these tokens.

Rules that follow:

1. Variable names stay as in the prototype. Tailwind colour names are the same words: `bg`, `surf`,
   `surf2`, `line`, `ink`, `mute`, `acc`, `acc-hi`, `acc2`, `acc3`, `on-warm`.
2. The theme is selected with `data-theme="dark"` or `data-theme="light"` on `<html>`. A theme only changes
   variable values.
3. The visitor's theme is stored in `localStorage` and applied by a tiny inline script before first paint.
   It is not read from a cookie on the server, so pages stay statically cacheable.
4. The default theme is a site setting (dark at launch, as in the prototype).
5. Radius, shadow, font and the type scale are tokens in the same way.
6. Category colours are derived in CSS from one hue per category, passed as a CSS variable.
7. No raw colour values and no default Tailwind palette colours in app code. A lint rule enforces this.
8. Colour utilities never use `dark:` variants.

## Why

- It matches the prototype exactly, so values can be copied without translation.
- One vocabulary: the word in the design doc, the CSS variable and the class are the same.
- Switching theme, or changing the accent from admin settings, is a change of variable values with no
  rebuild.
- Tailwind v4 is built around CSS variables, so this is the natural way to use it.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| CSS variables + Tailwind `@theme` (chosen) | Faithful to the prototype; runtime theming; one vocabulary | Short names (`surf2`) are less self-explaining than long ones |
| Rename tokens to shadcn's default names (`background`, `card`, `muted`, …) | shadcn components work with no restyling | Two vocabularies (prototype vs code); the mapping is not one-to-one |
| Tailwind `dark:` variants with fixed palette colours | Simple at first | Every component repeats both themes; admin accent change impossible; easy to drift |
| A CSS-in-JS theme object | Typed | Extra runtime; fights server components |

## Consequences

- shadcn/ui components are restyled once in `packages/ui` to use our token names.
- A token change is made in one file and documented in the design system in the same commit.
- A small inline script is needed for the theme; it must be covered by the CSP (nonce or hash).

## When to revisit

If the short token names cause real confusion for new team members, or if a white-label / multi-brand need
appears that needs a richer token structure.
