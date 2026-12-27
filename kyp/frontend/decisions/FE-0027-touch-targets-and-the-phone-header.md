# FE-0027 — Touch targets grow invisibly, and the phone header folds its search

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-FE-17 |
| **Amended** | 2026-12-27: the favorites count and its phone badge are gone ([FE-0037](./FE-0037-header-search-beside-the-logo-and-a-plain-heart.md)) |
| **Affects** | `packages/ui/src/tokens/theme.css` (`touch-target`), `Button`, `IconButton`, `Chip`, `TagPill`, `SortSwitch`, `Pagination`, `Breadcrumb`; `apps/web/features/navigation/` (`SearchBox`, `FavoritesButton`, `SidebarToggle`, `Logo`, the footer, the sidebar rows), `features/favorites/components/favorites-count.tsx`, `features/account/components/account-button.tsx`; [../ui-ux-design-system.md](../ui-ux-design-system.md) sections 6, 7 and 10 |

## Context

The design system asks for touch targets of at least 44×44px on phones, "even when the visible shape is
smaller", but the prototype's controls are 32 to 40px: header buttons 40px, action-bar buttons 38px, sort
options 34px, tags 32px, footer and breadcrumb links one text line. Making them all 44px would change every
screen and its approved screenshots. On a 360px phone with registration open the header also has no room:
the search field shrank to 28px.

## Decision

- **A `touch-target` utility** (`theme.css`) adds an invisible `::after`, centred on the control, of at
  least 44×44px, only on touch screens (`@media (pointer: coarse)`). A tap on it is a tap on the control.
  The look and the layout do not change. The control must be positioned: the shared components add
  `relative` (an `absolute` given by the caller wins, through `cn`).
- It is on `Button`, `IconButton`, `Chip`, `TagPill`, the `SortSwitch` options, `Pagination`, the
  `Breadcrumb` links and the header's own links and buttons.
- **Where neighbours are closer than the grown areas would allow, the control itself grows** on touch
  screens (`pointer-coarse:`): the footer links become 44px rows, the sidebar and drawer rows 44px high.
- **The phone header (below 640px):** the header `SearchBox` is a 44px magnifier pill. Its invisible field
  covers the pill, so a tap focuses it; while the form has focus it opens across the header. This is CSS only
  (`focus-within`), so it works before the page's JavaScript. The favorites count becomes a small badge on
  the heart, and the favorites button is 40×40. The search page's and the 404 page's boxes are unchanged.
- The phone browser test hit-tests each visible control: the centre and corners of a 44×44px square
  centred on it must all land on the control. That checks both the size and that no neighbour covers it.

## Consequences

- Phone screenshots change only where a control really grew (footer, drawer rows, header).
- A new control gets the rule by using the shared components; a hand-made one must add
  `relative touch-target` or be 44px itself, and the phone test finds it if it does not.
- Round controls keep their round look; the grown area is square.

## Alternatives considered

- **Make every control 44px on phones:** changes the look on every screen and pushes the header and action
  bar to wrap at 360px.
- **Padding instead of a pseudo-element:** changes the layout as much as a bigger control does.
- **Move the theme toggle into the drawer on phones:** still too wide with the "Log in" button at 360px,
  and hides a control people expect in the header.
