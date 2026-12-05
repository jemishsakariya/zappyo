# FE-0011 — Links inside text are always underlined

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | The team, after the axe check of the component gallery (P1-FE-05) |
| **Amends** | [FE-0001](./FE-0001-prototype-is-the-visual-source-of-truth.md) for links inside running text only |
| **Affects** | `apps/web/styles/globals.css` (the `a:not([class])` base rule), [../ui-ux-design-system.md](../ui-ux-design-system.md) sections 7.5 and 10 |

## Context

The prototype shows links in the accent colour and underlines them only on hover. The axe check of the
gallery failed `link-in-text-block`: inside a paragraph, a link told apart from the text around it by
colour alone breaks WCAG 1.4.1 (Use of colour) unless the two colours differ by 3:1, which our accent and
`--mute` text do not. Touch screens have no hover, so there the link would look like plain text.

## Decision

A link inside running text (a link with no classes of its own: paragraphs, CMS pages, blog posts, FAQ
answers) is underlined at rest, 1px thick and 2px below the text. On hover the colour moves to `--accHi`
and the underline becomes 2px. Links that are components (tiles, cards, nav items, chips, footer link
lists, breadcrumb, pagination) keep the prototype's look: they carry their own classes and are not in a
text block.

## Why

- Accessibility is a design principle and AA is required (ui-ux-design-system.md sections 1 and 10).
- It changes nothing in the prototype's three screens: they have no links inside running text.

## Consequences

- `RichText` (Phase 2) inherits the rule; it must not remove the underline.
- The gallery's axe test guards it.
