# BE-0022 — Ratings: the anonymous voter cookie, counters under a row lock, a summary above a minimum

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-12 (ratings) |
| **Affects** | `apps/api/src/modules/player-library/ratings.*`, `packages/validation/src/player-library/ratings.schemas.ts`, `PublicGameSummarySchema` and `PublicGameSchema`, settings group `player`, [../api-design.md](../api-design.md) (games), the website's rating buttons (P3-FE-04) |

## Context

Anyone may like or dislike a game, logged in or not, with one vote per voter per game. The table has two
voter columns: `player_user_id` and `visitor_hash` (exactly one is set). The visitor hash of
[../analytics.md](../analytics.md) section 4 changes every day, so it cannot keep one vote per visitor
(P3-PL-01 review). Open points: what identifies an anonymous voter, whether that needs consent, how the
counters stay right when requests run at once, what happens to a visitor's votes after login, and when a
rating is shown.

## Decision

- **Routes:** `GET`, `PUT` and `DELETE /v1/games/{slug}/rating` (body `{ value: 1 | -1 }` for `PUT`). Each
  answers `{ data: { myVote, summary } }`: the voter's own vote (`1`, `-1` or `null`) and the game's
  summary. Only public games; anything else is `404`. `PUT` and `DELETE` use the `rating` rate-limit bucket
  (30 a minute per IP). Answers are `no-store` (the routes read the player session).
- **A logged-in player votes as the player**, confirmed email or not (the vote needs no email; favorites do).
- **An anonymous voter is a random cookie**, `__Host-zappyo_voter` (over plain http in development,
  `zappyo_voter`): 32 random bytes, `HttpOnly`, `SameSite=Lax`, `Path=/`, kept for 400 days (the longest a
  browser keeps a cookie). The API sets it **only when a visitor without a player session votes**; reading
  a rating never sets it. The database stores only a keyed hash of it, HMAC-SHA-256 with a key derived from
  `ENCRYPTION_KEY` for this use alone (`zappyo-rating-voter`), so the raw value never reaches the database
  and a leaked table cannot be matched to browsers.
- **Consent:** the cookie is set only because the visitor pressed Like or Dislike, and it is needed to give
  them what they asked for: one vote they can change or take back. That is a strictly necessary cookie for a
  service the user explicitly requested, which needs no consent banner; it is never used for analytics or
  ads and is never sent to a third party. The exact rule per region still has the legal review before
  launch ([../analytics.md](../analytics.md) section 4, consent row).
- **After login the visitor's votes join the account.** When a rating request carries both a player session
  and a voter cookie, the visitor's votes move to the player first: where the player has no vote on that
  game the row simply changes owner (counters unchanged); where the player already voted, the player's vote
  wins, the visitor's row is deleted and its counter lowered. The voter cookie is then cleared. So a vote
  is never counted twice for the same person once they use the account.
- **Counters move in the same transaction as the vote, under a row lock.** The voter's row is read
  `FOR UPDATE`; a new row is inserted with `ON CONFLICT DO NOTHING`, and when another request inserted it
  first, the read is repeated (it then waits for that request). The change of `likes_count` and
  `dislikes_count` follows from the old and new value (a changed vote moves both counters), in plain SQL so
  the game's `updated_at` does not move (as in BE-0021), and never goes below zero.
- **The summary** is `{ likes, dislikes, likePercent }`, or `null` while the game has fewer votes than
  `ratingMinimumVotes` (settings group `player`, default 10, 0 shows every rating). It is part of the rating
  answer and of every game tile and game page (`rating` in `PublicGameSummarySchema` and
  `PublicGameSchema`), so tiles can show it. The minimum is read through the Redis cache of cached reads
  (`playerSettings`, made stale by any settings change).
- **Freshness:** tiles and pages are cached (Redis for 5 minutes, then the website's own cache), and a vote
  does not refresh them: a refresh per vote would cost far more than a slightly old count is worth. The
  rating buttons read the live answer. Saving the `player` settings group also refreshes game lists and the
  homepage (tags `games` and `home`), so a new minimum shows on tiles at once.
- **The `rated` order stays** likes descending, then dislikes ascending, then Popular (BE-0013). It does not
  use the minimum: the order only compares games, and a game with few votes ranks low by likes anyway.

## Why

- A random cookie is the only stable anonymous id that needs no fingerprinting and no account; setting it
  only on a vote keeps visitors who never vote free of any cookie from us.
- Locking the one vote row is simpler than a recount job and stays right under concurrent requests, which a
  single statement with a CTE cannot promise (its snapshot would not see a concurrent insert).
- A rating out of very few votes ("100%" from one vote) misleads; the minimum hides it until it means something.

## Consequences

- The website sends rating requests with credentials and shows `myVote` from the answer (P3-FE-04); it needs
  no copy of the vote in local storage.
- Account deletion (P3-BE-14) must lower the counters for the player's votes before the rows go.
- The admin panel's settings screen gets the `player` group (P3-AD).
- Clearing cookies gives a visitor a new vote: accepted, as for any anonymous vote.
