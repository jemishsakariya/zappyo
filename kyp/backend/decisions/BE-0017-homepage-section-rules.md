# BE-0017 — Homepage sections: settings per type, automatic rules, the public shape and the query budget

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-06 (homepage sections) |
| **Affects** | `apps/api/src/modules/homepage/`, `packages/validation/src/homepage/`, `packages/database/src/seed/homepage.ts`, `games.public-repository.ts` (`PUBLIC_GAME_ORDERS`), `games.public-service.ts` (`summariesById`), `categories.public-service.ts` (`listTreeWithIds`), [../api-design.md](../api-design.md) (homepage), the admin homepage screens (P3-AD-02/03) and the website homepage (P3-FE-04) |

## Context

The homepage is an ordered list of sections that admins add, rename, hide, reorder and configure
(`homepage_sections`, 15 types). The plan asks for a settings schema per type, a manual game list, a seeded
layout that matches the prototype, and `GET /v1/homepage` resolving every visible section "in as few queries as
possible". Open questions: what each type's settings are, what the automatic types show before Phase 7 has
popularity data, what the public answer looks like, and what happens when a section points at something that
is gone.

## Decision

- **Settings per type** live in `HOMEPAGE_SECTION_SETTINGS` (`@zappyo/validation`), one strict Zod schema per
  type with defaults: game types have `limit` (1–48) and, where a hand-picked list makes sense, `source`
  (`AUTOMATIC` / `MANUAL`); `FEATURED` has a `label` ("Game of the week"); `TRENDING` has `largeTilePositions`
  (the 2×2 tiles) and `chipCount`; `CATEGORY` and `COLLECTION` need the id they show; `PROMO_BANNER` has a
  headline, text, a link (a site path or an `https` address only) and a hue; `SEO_TEXT` has `bodyHtml`, sanitised
  on save; `AD_SLOT` has a `placementKey`; `DEVELOPER_CTA` has its heading, text and button label. The API stores
  the settings with their defaults filled in; a request body sends settings as a plain object and the server
  checks them against the section's type (`400` with `settings.<field>` paths). A new type, with no settings
  sent, starts from that type's defaults. A category or collection section must point at one that exists.
- **`GET /v1/admin/homepage/section-types`** (added to the routes) lists every type with `hasGames`,
  `allowsManualGames`, `isPerVisitor` and its default settings, so the admin panel does not hardcode the types.
- **Automatic rules** (until Phase 7 measures popularity and trending): `FEATURED` shows featured games
  (`is_featured`) in the Popular order, filled up with Trending games; the first is the hero. `TRENDING` uses
  the Trending order, `NEW` the newest first, `MOST_PLAYED` `plays_count` then Popular, `RECOMMENDED` the Top
  rated order (BE-0013). `CATEGORY` shows one category's games (any of a game's categories) in the Popular order;
  `COLLECTION` a published collection's games in its order; `CATEGORIES` the featured categories in tree order.
  `TRENDING` chips are the first `chipCount` featured categories.
- **Hand-picked lists** (`PUT …/games`) exist for `MANUAL` and for the automatic types switched to
  `source: MANUAL`; other types refuse them. They follow the collection rules (BE-0016): games must exist and
  not be in the bin, the list is replaced whole and moves `updatedAt`, a binned game keeps its link at the end.
- **The public answer** is `{ data: PublicHomepageSection[] }`, a union on `type`: game sections carry
  `games` (game tiles, `PublicGameSummarySchema`), `FEATURED` adds `label` and `heroImageUrl` (the hero's
  Featured image, or `null`), `TRENDING` adds `largeTilePositions` and `categories`, `CATEGORY` and `COLLECTION`
  add the category or collection they link to, the per-visitor types (`RECENTLY_PLAYED`, `FAVORITES`) carry only
  `limit`, and the content types carry their text. Ids never appear. `Cache-Control: public, max-age=60`.
- **A section with nothing to show is left out**, never an error: no public games, a hidden or deleted
  category, an unpublished or deleted collection, an empty intro text, or stored settings that no longer fit
  the type.
- **The query budget is fixed**: the public read is batched by kind (sections, hand-picked lists, one id list
  per automatic order in use, the category tree, every category section's games in one windowed query, every
  collection section's games in one lateral query, all tiles at once, all hero images at once), so the number of
  statements does not grow with sections or games (18 today, tested).
- **Order** is saved whole (`PUT …/order` lists every section once). At most 40 sections.
- **Seed**: `seedHomepageSections` creates the prototype's nine blocks in order (featured, continue playing,
  trending, the leaderboard ad, new this week, popular categories, most played, the intro text, the developer
  block) only when the homepage has no sections, so an admin's changes are never undone.
- **Audit**: `homepage.section_created`, `…_updated`, `homepage.sections_reordered`,
  `homepage.section_games_replaced`, `homepage.section_deleted`. Deleting a section deletes its row.

## Why

- Per-type schemas in the shared package let the admin form and the API check the same rules.
- Skipping a broken section keeps the homepage up when content changes under it.
- A fixed query budget keeps the busiest page cheap as admins add sections.
- Seeding only an empty homepage respects admin edits, deletions included.

## Other options

| Option | Why not |
|---|---|
| One loose `settings` object for every type | The admin form could save settings the website cannot draw. |
| A discriminated union in the request bodies | A `PATCH` that changes only the settings would have to send the type too. |
| One query per section | The number of queries grows with every section an admin adds. |
| `404` or an error section for a missing category or collection | One deleted collection would break the homepage. |
| Re-seed missing default sections on every seed | Brings back sections an admin deleted on purpose. |

## Consequences

- P3-BE-07 adds the homepage cache tag to every write here and to game, category and collection changes.
- P3-BE-08 may cache the resolved homepage in Redis (`cache:homepage`, kyp/backend/caching.md).
- Phase 5 fills `AD_SLOT`; Phase 6 hides `DEVELOPER_CTA` when submissions are closed; Phase 7's popularity and
  trending scores replace the temporary automatic orders without changing the shape.
