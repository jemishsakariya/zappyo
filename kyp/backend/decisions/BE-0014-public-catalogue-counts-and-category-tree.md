# BE-0014 — Public catalogue counts and the public category tree

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-03 (the public category and tag resources show game counts) |
| **Affects** | `apps/api/src/common/catalogue/public-games.ts`, `apps/api/src/modules/categories/` and `modules/tags/` (`*.public-*.ts`, `*.routes.ts`, the `recountGames` queries), `games.service.ts` (`setDisabled`) and `games.repository.ts` (`recountCatalogue`), `packages/database/src/sql.ts`, the migration `20261215140000_recount_catalogue_without_disabled_games`, `packages/validation/src/categories/public-category.schemas.ts` and `tags/public-tag.schemas.ts`, [../database-design.md](../database-design.md) section 5, [../api-design.md](../api-design.md) |

## Context

`GET /v1/categories` and `GET /v1/tags` show how many games each category and tag has. The website prints
these numbers ("Puzzle · 42 games"), and the design system says numbers are real: the count must match what
the category's own game list shows.

`categories.games_count` and `tags.games_count` (Phase 2) counted published games that are not in the bin.
A **disabled** game (`is_disabled`, the emergency switch) is published but hidden from the public, so the
stored counts were one too high for every disabled game. They were also not recounted when a game was
disabled or enabled.

The category page also needs tag pills: the tags of the games in that category, each with its count there.
That count depends on the category, so it cannot be stored on the tag.

The public game rule (published, not in the bin, not disabled, something to play: BE-0013 and P3-BE-02) was
written inside the games module; the tag pills need the same rule in SQL.

## Decision

- **Stored counts follow the public:** `games_count` counts the games that are `PUBLISHED`, not in the bin
  and **not disabled**. Disabling and enabling a published game recounts its categories and tags in the same
  transaction, like publish, unpublish, re-categorise, bin and restore already do. A data migration recounts
  every existing row once.
- **The stored count does not check "something to play".** A published game always had a playable build or
  address when it was published; the build can only stop being ready through actions that unpublish the
  game or replace its active build. Checking builds in every recount would cost a join for a case the
  publishing rules already prevent. The live counts below do check it.
- **Tag counts within a category are counted live:** `GET /v1/tags?category=<slug>` groups the public games of
  that category (any of their categories) by tag, with the full public rule in SQL. A tag no such game has
  is left out. A hidden, deleted or unknown category gives an empty list, not an error.
- **One shared public rule:** `apps/api/src/common/catalogue/public-games.ts` holds the rule twice, as a
  Prisma `where` (`PUBLIC_GAME_WHERE`) and as an SQL fragment for raw queries (`PUBLIC_GAME_SQL`, alias `g`),
  next to `VISIBLE_CATALOGUE_WHERE` (visible, not deleted). `@zappyo/database` exports Prisma's `sql` tag so
  modules can compose such fragments without importing Prisma's generated paths.
- **The public category tree is a flat list in tree order**, each item with `depth` and `parentSlug`, like
  the admin tree. Only visible categories appear, and a category under a hidden parent is hidden too: the
  tree is walked from the roots, so a hidden branch is never reached. `GET /v1/categories/{slug}` gives one
  visible category with its description, banner and `ancestors` (for breadcrumbs); a category under a
  hidden parent is `404` there too.
- **The tag list is paginated** and sorted by `-gamesCount` (the default), `gamesCount`, `name` or `-name`;
  ties go by name, and each order ends with the id.
- FAQs and SEO data on the category resource come with Phase 4, when those tables exist.

## Why

- A count that includes disabled games disagrees with the category's game list, and the design system forbids
  numbers that are not real.
- Stored counts keep the tree, which every page's sidebar reads, to one query without grouping.
- Live counts within a category are the only correct ones, and a category has few games, so the grouping is
  cheap (the indexes on `game_categories` and `game_tags` cover it).
- One module for the rule keeps the game lists, related games and tag pills from drifting apart.

## Other options

| Option | Why not |
|---|---|
| Count live everywhere | Every page's sidebar would group all games on each request. |
| Keep counting disabled games and subtract on read | Two sources of truth for one number. |
| A nested tree (`children` arrays) | The admin tree is already flat with `depth`; the website renders both kinds of list from it, and a flat list keeps the order explicit. |
| Store per-category tag counts | A new table kept in step on every game change, for a list that is cheap to count. |

## Consequences

- The admin panel's game counts on the tags and categories screens now show the public count (a disabled
  game is not in it); [../../adminpanel/screens.md](../../adminpanel/screens.md) says so.
- Any new way to change a game's status, bin state, disabled flag, categories or tags must call
  `recountCatalogue`; the integration test in `categories.public.integration.test.ts` checks the count
  against the public list after each of them.
- Phase 4 adds FAQs and SEO fields to `GET /v1/categories/{slug}` without changing the rest of the contract.
