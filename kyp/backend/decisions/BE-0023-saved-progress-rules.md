# BE-0023 — Saved progress: one save per player and game, 16 KB at most, only for games that ask for it

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-13 (saved progress) |
| **Affects** | `apps/api/src/modules/player-library/progress.*`, `packages/validation/src/player-library/progress.schemas.ts`, settings group `player`, [../api-design.md](../api-design.md) (player-library), the player's `progress_save` and `progress_load` answers (P3-FE) |

## Context

The Game SDK lets a game save and load one value (`progress_save`, `progress_load`), any JSON up to
`MAX_PROGRESS_BYTES` (16 KB), and the player refuses both today. The plan asks for load and save endpoints
for games with the `PROGRESS` capability only, with a size limit set in the settings. Open points: how to
name the game, how big a save may be, who may save, and what a refused save answers.

## Decision

- **Routes:** `GET` and `PUT /v1/me/progress/{slug}`; the game is named by slug as in the rest of the player's
  library (BE-0021). `GET` answers `{ data: { data, savedAt } }` (both `null` when there is no save); `PUT`
  takes `{ data }` (any JSON) and answers the same shape. There is no delete route: saving `null` removes the
  save (the SDK lets a game save `null`, and `loadProgress` answers `null` for no save, so the two mean the
  same), and account deletion removes all of a player's saves (P3-BE-14).
- **Who:** a logged-in player with a confirmed email, as [BE-0020](./BE-0020-player-account-rules.md) set for
  saved progress (`403 EMAIL_NOT_VERIFIED` otherwise). A visitor gets `401`; the website keeps no save for
  visitors (the player answers the game's request with nothing). Only the owner ever reads a save.
- **Which games:** public games whose runtime configuration lists the `PROGRESS` capability. Any other
  public game answers `422 PROGRESS_NOT_SUPPORTED`; a game players cannot see answers `404`.
- **Size:** counted as the bytes of the value's JSON text, never more than `PROGRESS_MAX_BYTES` (16 KB, equal
  to the SDK's limit, kept equal by a test). The setting `progressMaxBytes` (settings group `player`,
  1,024 to 16,384, default 16,384) may lower it. A bigger save is `413 PAYLOAD_TOO_LARGE` and changes
  nothing. Text that is not JSON is `400`.
- **One row per player and game** (`game_progress`, primary key `(player_user_id, game_id)`), written with
  one upsert, so the last save wins; `size_bytes` and `saved_at` are kept with it. The size is counted in
  `progressSizeOf` (`packages/validation`), the same way the SDK counts it.
- **Rate:** the player already limits a game to 6 saves a minute (`rate-limiter.ts`); the API adds no bucket
  of its own beyond `global-public`, since every save needs a session.

## Why

- Keeping the API's limit at the SDK's means a save the SDK accepts is never refused for its size by default,
  while the owner can still lower it.
- A refusal per game capability keeps games that never asked for saving from storing data at all.

## Consequences

- `PROGRESS_NOT_SUPPORTED` joins the error codes ([../conventions.md](../conventions.md)).
- The website's player answers `progress_save` and `progress_load` through these routes for a logged-in player
  on a game with the capability (frontend Phase 3 plan), and keeps refusing them otherwise.
- Account deletion (P3-BE-14) removes the player's saves (the foreign key cascades).
- The admin panel's player settings screen (P3-AD-10) shows `progressMaxBytes` next to `ratingMinimumVotes`.

## Alternatives considered

| Option | For | Against |
|---|---|---|
| Any logged-in player, confirmed email or not | Saves work from the first visit | Goes against BE-0020, which lists saved progress among the features that need a confirmed email |
| A `DELETE` route | Plain REST | The SDK has no delete; saving `null` already means "no save" |
| A size limit of its own in the API | Independent of the SDK | A save the SDK accepts could be refused; one number kept equal by a test is simpler |
