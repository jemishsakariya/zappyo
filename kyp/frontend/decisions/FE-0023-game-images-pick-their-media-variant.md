# FE-0023 — Game images pick their media variant with a `next/image` loader

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-FE-02 |
| **Affects** | `apps/web/features/catalog/lib/media-image-loader.ts`, `features/catalog/components/game-art.tsx` (`GameArt`, used by every tile and card); [../performance.md](../performance.md) section 3; [../ui-ux-design-system.md](../ui-ux-design-system.md) section 10 |

## Context

The API gives one URL per game image: its widest WebP variant (`…/w1280.webp`, or `w640`/`w320` for a
smaller upload; [../../backend/storage.md](../../backend/storage.md)). The worker also writes every
standard width up to that one (320, 640 and 1280 px, `MEDIA_VARIANT_WIDTHS`), in WebP and AVIF. A tile is
drawn about 120 px wide, so drawing the URL as given downloads a 1280 px file for every tile: dozens of them
on the homepage.

The Next.js image optimizer could resize it, but it would fetch and re-encode files the worker has already
sized, needs the media host in `next.config` at build time (the host is runtime configuration), and runs on
the website's server.

## Decision

- `GameArt` draws the image with `next/image` and a **custom loader**, `mediaImageLoader`. For each width
  in the `srcset` it returns the smallest standard variant that covers it (`w320`, `w640` or `w1280`),
  never wider than the variant the API gave. Any other URL is returned unchanged.
- The browser chooses from that `srcset` with the `sizes` each component sets, so a tile loads `w320` and a
  2×2 tile or a card on a wide screen `w640`.
- A loader is a function, so `GameArt` is a small client component; `next/image` is one already.
- The image inside a tile or card has empty `alt`: the link around it already carries the game's title as
  text, and repeating it makes screen readers read the title twice (axe `image-redundant-alt`).

## Why

- Each tile downloads a file close to its drawn size, with no server work.
- The rule lives in one function with unit tests, next to the storage naming rule it depends on.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| A loader that picks the variant (chosen) | No server work; small files; tested in one place | Only WebP: `next/image` draws one `<img>`, so the AVIF variants are not used yet |
| The Next.js image optimizer | AVIF and any width | Re-encodes files already sized; media host fixed at build time; CPU on the website |
| The URL as given (`unoptimized`) | Simplest | A 1280 px file for a 120 px tile |
| A `srcset` built by the API | No naming rule in the website | A larger API answer for every tile; the rule is the same |

## Consequences

- If the storage naming of variants changes, `mediaVariantUrl` and its tests change with it.
- AVIF can come later with a `<picture>` element if measurements show it is worth it.
