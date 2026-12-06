# AD-0008 — Sortable list and tree on dnd-kit core, with our own keyboard handling

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | Team (P2-AD-01) |
| **Affects** | `apps/admin/components/sortable`, every screen that orders things ([../ui-ux.md](../ui-ux.md) section 9), [../../tech-stack.md](../../tech-stack.md) |

## Context

The admin panel orders many things by drag and drop: categories (a tree), homepage sections, collection
games, screenshots, navigation and FAQ items, and the games' manual order. [../ui-ux.md](../ui-ux.md)
section 9 asks for a grip handle, a visible landing place, a full keyboard alternative (Space, arrows,
Space, Escape) with "Move up / Move down" in the row menu, automatic saving, and a snap back when saving
fails.

dnd-kit is on the tech sheet. It now ships two families:

- the classic packages `@dnd-kit/core` 6.3, `@dnd-kit/sortable` 10.0 and `@dnd-kit/utilities` 3.2 (last
  released December 2024, stable, widely used, React 19 works);
- the new `@dnd-kit/react`, still at 0.x, with an API that changes between minor versions.

Categories nest up to three levels (`CATEGORY_MAX_DEPTH`, [../../backend/database-design.md](../../backend/database-design.md)
section 5). dnd-kit's own keyboard sensor moves items by measuring their boxes on the screen. It knows
nothing about levels, so it cannot move an item into or out of a parent.

## Decision

1. Use the **classic packages**, pinned in the pnpm catalog: `@dnd-kit/core` 6.3.1, `@dnd-kit/sortable`
   10.0.0, `@dnd-kit/utilities` 3.2.2. Move to `@dnd-kit/react` once it reaches 1.0.
2. dnd-kit handles **only the mouse and touch** (its pointer sensor, starting from the grip after 4 pixels).
   The **keyboard is our own**: Space or Enter on a grip picks the row up, the arrows move it (in a tree,
   right and left change the level), Space drops, Escape cancels, and moving the focus away cancels.
   Every step is announced in our own live region.
3. The ordering rules live in one **pure module** (`sortable-order.ts`, no React and no browser). The
   mouse, the keyboard and the row menu all ask the same functions where an item may go, so the three can
   never disagree.
4. A tree is drawn **flat**, each item followed by its descendants, and a move is "this item, at this place
   in the flat list, at this depth". The tree takes `maxLevels`. An item moves with its descendants, may
   go at most one level deeper than the item above it, and the whole family must stay within
   `maxLevels`. Dragging sideways changes the level every 24 pixels.
5. A move saves **one request's worth at a time**. A list gives `onReorder(orderedIds)`. A tree gives
   `onMove({ id, fromParentId, parentId, orderedIds })`, where `orderedIds` is the complete list of the new
   parent's children, which is the body `PUT /v1/admin/categories/order` expects. The new order shows at
   once. Grips stay focusable but do nothing while saving (`aria-disabled`). A failed save puts the old
   order back, says so in the live region and shows the error toast.
6. While a row is dragged sideways, the level it would land at is shown by the row's **transform**, not
   its margin. dnd-kit takes a change in the dragged row's layout out of the drag distance it reports, so a
   margin would change the result of the drop.

## Why

1. **Stable over new.** The classic packages are stable and widely used. `@dnd-kit/react` could change its
   API under us, and every screen that orders things would follow it.
2. **The keyboard needs to know about levels.** Our own handling is a small key handler on top of the rules
   module, works in jsdom tests without a layout engine, and lets every announcement say where the item is
   ("Platform, position 1 of 1 in Shooter").
3. **One set of rules.** Mouse, keyboard and menu all use the same tested functions, so a place the mouse
   cannot reach cannot be reached with the keyboard either.
4. **The saves match the API.** One move is one parent change and one order of siblings, which the
   categories endpoints accept as they are.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| dnd-kit classic packages, our keyboard handling (chosen) | Stable; full control over keys and announcements; testable without a browser | We own the keyboard code |
| dnd-kit classic packages with its `KeyboardSensor` | Less code | Works by measuring the screen and knows no levels, so it cannot nest or un-nest; untestable in jsdom |
| `@dnd-kit/react` 0.x | The maintained future of dnd-kit | Pre-1.0 API, still changing |
| Only "Move up / Move down" buttons | No library | Drag and drop is in the spec; poor for long lists |

## Consequences

- `components/sortable` exports `SortableList` and `SortableTree`. Screens never import dnd-kit directly.
- The categories screen (P2-AD-05) passes `maxLevels={CATEGORY_MAX_DEPTH}`, sends a `PATCH` with the new
  `parentId` when `parentId !== fromParentId`, then `PUT /v1/admin/categories/order`.
- Each save sends one request (two for a tree move to another parent). Another admin's change shows on
  the next reload.
- React already puts the focus back on a focused element that a render moves, so the keyboard keeps the
  focus on the grip with no extra code (checked in Chromium, Firefox and WebKit).

## When to revisit

When `@dnd-kit/react` reaches 1.0, or if a screen needs dragging between two lists.
