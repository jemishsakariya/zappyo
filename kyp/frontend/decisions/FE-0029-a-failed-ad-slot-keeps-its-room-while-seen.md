# FE-0029 — A slot whose ad failed keeps its room while it is seen

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | The team, at P5-PL-03; confirmed by the owner on 2026-12-16 |
| **Affects** | `apps/web/features/ads/components/ad-slot-view.tsx`; [../ads-and-consent.md](../ads-and-consent.md) sections 3 and 12; amends the "Unfilled or blocked" rule of section 3 |

## Context

The rules say a slot that gets no ad collapses cleanly, label and box in one step, and that the page never
shifts (ads-and-consent.md section 1, rules 2 and 4). Both cannot hold when the slot is on the screen: a
provider that never answers is given up at the registry's time limit (10 s), and closing the slot then
pushes up everything under it. P5-PL-03 measured it with the test provider told to time out: a blog post on
a phone (390 × 844) reached a layout shift of 0.1005, and a game page in a tall phone window 0.127, over
the 0.1 limit. A slot that closes while it is off the screen moves nothing the visitor sees: below the
screen nothing visible moves, and above it the browser's scroll anchoring keeps the content in place.

## Decision

- **Off the screen, a failed slot closes at once**, as before: label and box in one step.
- **On the screen, it is emptied:** the provider's content is cleared, the label is hidden (`invisible`,
  so it keeps its line), the slot is `aria-hidden` and marked `data-ad-state="emptied"`, and its reserved
  room stays. An `IntersectionObserver` with no margin closes it as soon as no part of it is on the
  screen.
- **A browser without `IntersectionObserver`** cannot tell, and closes the slot at once.

## Consequences

- No failure of an ad moves the page: the layout shift stays at 0 for a slot given up while seen (measured
  in `tests/site-wide/ads.spec.ts`).
- A visitor may see an empty gap of the slot's size, without a label, until they scroll it away. It is the
  same room the slot kept while it waited.
- Tests that check a failed slot is gone either take it off the screen first, or count only the slots still
  drawn as ads (`shownSlots` in `apps/web/tests/support/ad-fakes.ts`).
