# FE-0001 — The owner's prototype is the visual source of truth

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Amended** | 2026-12-05: colour values now come from the Zappyo logo ([FE-0008](./FE-0008-brand-colours-from-the-logo.md)). Everything else still comes from the prototype |
| **Decided by** | Owner |
| **Affects** | `apps/web`, `packages/ui`, [ui-ux-design-system.md](../ui-ux-design-system.md), [prototype-reference.md](../prototype-reference.md) |

## Context

The original spec asks for an original, modern gaming UI but does not say what it looks like. The owner
then supplied a clickable prototype (kept in [../prototype/](../prototype/README.md)) and said this is the
UI/UX to build. Without a rule, each screen could drift toward the taste of whoever builds it.

## Decision

The prototype decides how the public website looks and feels: layout, colours, typography, spacing,
component shapes, states and wording. The design system document is the written form of the prototype, and
code follows the design system.

Rules that follow:

1. A value in the design system must come from the prototype, or from a recorded decision.
2. Where the prototype is silent (light theme in use, phone drawer, error states, extra pages), we extend
   it using the same tokens and component shapes, and write the extension into the design system.
3. Where the prototype is wrong or is only a stand-in, we do **not** copy it. The known cases are listed in
   [prototype-reference.md](../prototype-reference.md): the placeholder brand, forced dark theme, fake data
   and ratings, striped thumbnails, the short sidebar background, clickable `<div>`s, in-memory navigation.
4. The prototype's **code** is never copied. Only its design is.

## Why

- It is what the owner asked for.
- One reference stops arguments about taste and keeps every screen consistent.
- Exact values (colours in oklch, sizes, radii) are already there, so nothing has to be guessed.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Follow the prototype (chosen) | Matches the owner's wish; consistent; fast | We must handle the gaps and mistakes in it ourselves |
| Design a new look from the spec | Freedom | Ignores the owner's input; slow; inconsistent |
| Use stock shadcn/ui styling | Fastest | Looks generic; not what the owner showed |

## Consequences

- Every new screen is checked against the design system, and through it against the prototype.
- When the owner supplies a new or updated prototype, the design system is updated first, then the code.
- The brand in the prototype is a placeholder; the owner will supply Zappyo's logo files (listed in the design system). The owner
  supplied them on 2026-12-05 (`kyp/reference/brand/`, [FE-0008](./FE-0008-brand-colours-from-the-logo.md)).

## When to revisit

When the owner provides a new design, a brand guide, or asks for a visual change.
