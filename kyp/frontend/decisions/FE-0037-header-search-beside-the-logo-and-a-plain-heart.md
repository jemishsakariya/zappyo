# FE-0037 — The header's search starts where the sidebar ends, and its heart has no number

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-27 |
| **Decided by** | Owner |
| **Affects** | `apps/web/features/navigation/components/` (`site-header.tsx`, `header-buttons.tsx`, `header-nav.tsx`), `apps/web/features/favorites/` (`FavoritesCount` removed); [../ui-ux-design-system.md](../ui-ux-design-system.md) section 7.1 |

## Context

The prototype (FE-0001) centres the search box in the header and shows the number of favorites beside the
heart. The number lives on the device, so its space was reserved to keep the header still (FE-0005). With no
favorites, which is most visitors, that space looked like an empty button. The owner looked at the real
header and asked for both to change.

## Decision

1. **The heart is a 40×40 icon button**, the same shape as the theme button beside it. It never shows a
   number, on any screen size, and links to `/favorites` as before. The badge on phones (FE-0027) is gone too.
2. **From 640px the search box starts at 232px**, where the open sidebar ends, right after the logo. The
   menu button and logo sit in a fixed 202px box: 16px header padding + 202px + 14px gap = 232px.
3. **It stays there when the sidebar is collapsed to the rail.** The rail ends at 64px, under the menu
   button, so the box cannot follow it; standing still also keeps the header calm while the sidebar moves.
4. **The header menu's links move after the search box**, because the box now comes directly after the logo.
   The box keeps at least 160px; a long menu is clipped first, as before.
5. Below 640px nothing else changes: the search stays the magnifier pill of FE-0027.

## Consequences

- The header no longer waits for the device, so nothing in it can move after hydration.
- How many favorites a visitor has is seen on `/favorites` only.
- The sidebar's open width (`w-58`) and the 202px box (`w-50.5`) belong together. `tests/shell.spec.ts`
  fails when they no longer line up.

## Alternatives considered

- **Hide only the empty space and keep the number once there is one:** the header would move when the number
  appears, and the owner does not want the number.
- **Let the search box follow the collapsed sidebar:** it would jump at every toggle and still could not
  reach the rail's edge.
