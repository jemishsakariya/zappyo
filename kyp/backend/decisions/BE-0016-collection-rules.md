# BE-0016 — Collection rules: status, publication date, game list, public shape and the cover

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-05 (collections) |
| **Affects** | `apps/api/src/modules/collections/`, `apps/api/src/modules/media/` (`usageOf`, the media list permissions), `packages/validation/src/collections/`, [../api-design.md](../api-design.md) (collections, media), [../auth-and-permissions.md](../auth-and-permissions.md), the admin collection screens (P3-AD-04/05) and the website collection page (P3-FE-08) |

## Context

A collection is a hand-picked, ordered list of games with a title, a description, a cover image and a
content status (`DRAFT` / `PUBLISHED`). The plan asks for admin create, edit, delete and an ordered game list,
and a public list and page that keep the admins' order and leave out games the public cannot see. Several
questions were open: when the publication date is set, what happens to a collection's game that goes to the
bin, what the public page returns, how its game count is worked out, and how an editor who has only
`collections.manage` picks a cover.

## Decision

- **Status and date.** A new collection is `DRAFT` unless it is created `PUBLISHED`. `publishedAt` is set the
  first time a collection becomes `PUBLISHED` and is kept when it goes back to `DRAFT` and is published again,
  so "newest first" does not reshuffle on a quick unpublish. Only `PUBLISHED` collections that are not deleted
  are public; anything else is `404` publicly.
- **Edits** carry the `updatedAt` the admin read; a different value is `409 STALE_UPDATE` (the same rule as
  games). Replacing the game list also moves `updatedAt`. A slug used by another collection that is not
  deleted is `409 SLUG_TAKEN`; the slug is made from the title when not given. The description goes through
  the rich-text sanitiser. The cover must be an image in the media library.
- **The game list** is replaced whole (`PUT …/games`, at most 200 ids, no repeats) and kept in the order sent.
  Every id must be a game that exists and is not in the bin, else `400 VALIDATION_ERROR`. A game that is a
  draft, unpublished or disabled may be in the list: admins see it with `isVisibleToPlayers: false`, and the
  public never sees it. A game in the bin keeps its link: it drops out of the admin and public lists, and when
  the list is saved it moves after the saved games in its old order, so a game restored from the bin comes
  back at the end of the collection.
- **The public page** is `{ data: { slug, title, descriptionHtml, coverUrl, coverAltText, isIndexable,
  gamesCount, publishedAt, games }, meta }`: `games` is one page of game tiles (`PublicGameSummarySchema`, the
  same as every game grid) and `meta` is the usual page meta for those games. `gamesCount` is the live count
  of public games, worked out in the query, not stored. The public list is newest first (`publishedAt`, then
  the id) and returns no game tiles. Both send `Cache-Control: public, max-age=60`. Ids never appear.
- **The cover** is a media usage (type `COLLECTION`, role `COVER`), so the media library refuses to delete a
  cover in use (`422 MEDIA_IN_USE`), and the media list (`GET /v1/admin/media`, the picker) is open to
  `collections.manage`, like `games.edit` and `categories.manage`.
- **Audit**: `collections.created`, `collections.updated`, `collections.games_replaced` (before and after ids)
  and `collections.deleted`. Deleting is a soft delete.

## Why

- Keeping the first publication date matches games ([../game-pipeline.md](../game-pipeline.md)) and keeps the
  public order steady.
- Letting drafts sit in a collection lets an editor build a collection before its games go live, while the
  public rule (`PUBLIC_GAME_WHERE`) stays the single filter.
- Refusing binned ids on save keeps the admin from adding games they cannot see; keeping the existing links
  means emptying the bin by mistake does not destroy hand-made order elsewhere. Moving them to the end avoids
  two games with the same position.
- One tile shape keeps the website's collection grid the same component as every other grid; a live count
  cannot drift when a game is unpublished or disabled.

## Other options

| Option | Why not |
|---|---|
| Set `publishedAt` on every publish | Reorders the public list after a quick unpublish and republish. |
| Remove a collection's links when a game goes to the bin | A restore would lose the game's place in every collection. |
| Keep binned games at their old position | Two games share a position after the next save; the order becomes the id order. |
| A stored `games_count` on the collection | Has to be recounted on every game status change. |
| Games as a separate endpoint (`/v1/collections/{slug}/games`) | Two requests for one page; the page needs both. |

## Consequences

- P3-BE-07 adds the cache tags for collection writes and for game changes that affect collections.
- P3-BE-06's `COLLECTION` homepage section reads the same published-collection rule and skips a deleted one.
- Phase 4 lists published collections in the sitemap (`collections`), using `isIndexable`.
