# FE-0024 — Ad slots reserve their size with CSS and show placeholders only when asked

| | |
|---|---|
| **Status** | Accepted; amended by [decision 0027](../../decisions/0027-phase-5-advertising-rules.md) (Phase 5: sizes from the ad configuration as CSS variables, the placeholder setting removed). Done in P5-FE-04 (2026-12-16): `placements.ts`, `AdSlotBox` and `WEB_SHOW_AD_PLACEHOLDERS` are gone; the CSS-breakpoint rule below still holds, with the sizes as CSS variables ([../ads-and-consent.md](../ads-and-consent.md) section 3) |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-FE-14 |
| **Affects** | `apps/web/features/ads/` (`AdSlot`, `AdSlotBox`, `lib/placements.ts`), `lib/config.ts` (`WEB_SHOW_AD_PLACEHOLDERS`), the home, list and game pages; [../ads-and-consent.md](../ads-and-consent.md) section 3 |

## Context

Phase 3 must leave room for ads so that Phase 5 changes no layout, but there are no ads, no placement
API and no consent tool yet. [../ads-and-consent.md](../ads-and-consent.md) says the slot's size "for the
current device class" is known on the server, yet the server cannot see the visitor's screen: the same HTML
goes to phones and desktops, and pages are cached by URL. Production must show nothing until real ads
exist, while development and the browser tests must see the slots.

## Decision

- The four prototype placements are a static seed in `features/ads/lib/placements.ts`, each with a phone
  size and a larger-screen size. Phase 5 replaces the seed with the API's placements; pages keep using
  `<AdSlot placement="…" />`.
- The **reserved size is CSS**: the box's height and largest width are classes for phones and for the
  `tablet` breakpoint up (640px). The browser applies the right one before the first paint, so the server
  HTML is the same for every device and nothing shifts. A leaderboard is never wider than its column; the
  sidebar box keeps the prototype's 300:250 with a 260px cap.
- The development placeholder (dashed, striped, the placement's name and size) is drawn only when
  `WEB_SHOW_AD_PLACEHOLDERS=true`: in `.env.example` and the Playwright website server, never in
  production. When it is off, `AdSlot` renders nothing — no label, no box, no space — exactly what a
  disabled placement will do.
- The slot is not a landmark (a page can have several), and its "Advertisement" label is plain text.

## Why

- CSS breakpoints are the only way the server's HTML can hold the right size for every device without
  guessing from the user agent, which would split the cache and still guess wrong.
- One flag keeps production clean now and lets the tests measure the real layout with the slots in place.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Size chosen on the server from the user agent | One size in the HTML | Guesses wrong for tablets and resized windows; one cache entry per device class |
| Size chosen in the browser after load | Exact device | The page moves when the box appears (layout shift) |
| Placeholders whenever `NODE_ENV` is not production | No new variable | The browser tests run a production build, so they would never see the slots |
| **CSS sizes per breakpoint, placeholders behind a flag** | Zero shift, one HTML, tests see the slots | One more variable to keep off in production |

## Consequences

- Phase 5 swaps the static seed for the API's placements and the placeholder for the provider's fill; the
  box and its classes stay.
- `ads-and-consent.md` section 3's "known on the server" means "in the server's HTML, by CSS".
