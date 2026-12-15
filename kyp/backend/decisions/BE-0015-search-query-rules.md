# BE-0015 — Search query rules: blank text, length, ranking and typo-tolerant suggestions

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-04 (public search and suggestions) |
| **Affects** | `apps/api/src/modules/search/`, `games.public-repository.ts` and `games.public-service.ts` (`findSummariesByIds`, `summariesByIds`), `packages/validation/src/search/search.schemas.ts`, [../api-design.md](../api-design.md) (search), [../database-design.md](../database-design.md) section 12 |

## Context

`GET /v1/search` and `GET /v1/search/suggestions` take text typed by anyone. The plan asks for ranking by
text match then popularity, suggestions that survive a small typo, a length cap, and no errors for blank text
or special characters. P3-BE-01 built the columns: `games.search_vector` (title A, tag and category names B,
short description C, long description D) with a GIN index, and a trigram index on `title`.

Two facts shaped the rules:

- PostgreSQL's default `word_similarity` threshold for the `<%` operator is 0.6. One wrong or missing letter
  in a short word is below it: "pzzle" is 0.5 from "Puzzle".
- PostgreSQL text cannot hold a NUL character; a query with one would fail inside the database.

## Decision

- **The text (`q`)** is trimmed and at most 100 characters (`SEARCH_QUERY_MAX_LENGTH`, shared with the
  website); longer is `400`. Control characters (NUL, line breaks inside the text and the like) are `400`.
  Missing or blank text is no search: `200` with an empty page, so the website and links never get an error
  for an empty box. Every other character is passed as a bound parameter, never built into SQL.
- **Search** uses `websearch_to_tsquery('english', q)`, so visitors get familiar syntax: words, "quoted
  phrases", `or`, `-excluded`, with English stemming ("races" finds "racing"). Text with no searchable word
  (only stop words or signs) matches nothing. Order: `ts_rank_cd` descending (a title match outranks a
  description match through the weights), then `popularity_score` descending, then the Popular order of
  BE-0013 (`sort_order`, newest first), then the id. Paginated like every list (`listOf` meta).
- **Suggestions** use the trigram word similarity of `q` to the title (`q <% title`, so a prefix or one typo
  matches), with the threshold set to 0.4 for that one transaction (`set_config(…, true)`), which keeps the
  trigram index in use. Closest first, then the search order's popularity rules. At most 8; text shorter than
  2 characters gets none.
- **Both answer with game tiles** (`PublicGameSummarySchema`), the same as every game list: the search module
  ranks ids with the public rule in SQL, and the games module's `summariesByIds` loads the tiles in that
  order, checking the public rule again.
- **Both count against the `search` rate-limit bucket** (60 a minute per address, shared by the two routes)
  on top of `global-public`, and send `Cache-Control: public, max-age=60` like other public lists.

## Why

- An empty answer for a blank box is what a visitor expects; an error page would be noise.
- `websearch_to_tsquery` never fails on odd input, unlike `to_tsquery`.
- A threshold of 0.4 catches one-letter typos in short words while the closest titles still come first, and
  setting it per transaction leaves every other query untouched.
- One tile shape keeps the website's search grid the same component as every other grid.

## Other options

| Option | Why not |
|---|---|
| `400` for a blank query | Turns an empty search box into an error. |
| `plainto_tsquery` | No phrases or exclusions, which visitors try. |
| `word_similarity(q, title) > 0.4` in the `WHERE` | Correct but cannot use the trigram index. |
| A trigram fallback inside `/v1/search` when nothing matches | Mixes two rankings in one list; suggestions already cover typos while typing. |
| A separate slim suggestion shape | A second mapper and schema for a subset of the tile. |

## Consequences

- Phase 7 records search terms and empty searches (`/v1/admin/analytics/search-queries`) from these routes.
- P3-BE-08 caches suggestions in Redis (`cache:search:suggest:{queryHash}`) if measuring shows the need.
- When the catalogue reaches thousands of games, decision [0009](../../decisions/0009-postgres-full-text-search-first.md)
  is revisited.
