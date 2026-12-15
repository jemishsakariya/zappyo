# FE-0026 — The account keeps the player's library; the device keeps a copy

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-FE-16 |
| **Affects** | `apps/web/features/account/lib/library-sync.ts`, `features/account/lib/session-store.ts`, `features/favorites/lib/`, `features/recently-played/lib/`, `features/player/components/` (`PlayerFrame`, `GamePagePlayer`), `services/player-library.service.ts`, `packages/game-adapters` (`PlayerControllerCallbacks.onProgressSave` and `onProgressLoad`, `HostMessenger.refuse`); [../game-player.md](../game-player.md), [../security.md](../security.md) section 10 |

## Context

Favorites (P3-FE-10) and recently played (P3-FE-11) are kept on the device, so a visitor needs no account.
A logged-in player expects them on every device. The API keeps both in the account
([BE-0021](../../backend/decisions/BE-0021-player-library-rules.md)): favorites only for a confirmed email,
recently played for any session, and a sync call for each that merges a browser list once. Saved game
progress (SDK `saveProgress` / `loadProgress`) is stored only in the account, for a confirmed email
([BE-0023](../../backend/decisions/BE-0023-saved-progress-rules.md)). The player refused every progress
request until now.

## Decision

- **The account is the source of truth; the device lists are its copy** while a player is logged in. The
  pages, hearts, header count and homepage strips keep reading the device lists, so nothing else changes.
- **When the lists meet** (`startLibrarySync`, called from the session store):
  - At **login**, the device lists are merged into the account (favorites in parts of 200, the oldest part
    first so the newest stay first; plays with their own times), then the device takes the account's lists.
  - When the email becomes **confirmed** in this tab, the favorites are merged the same way.
  - On a **page load** with a session, the device takes the account's lists without sending its own: a
    game removed on another device stays removed. Recently played is merged instead (a union, the latest
    time wins, 50 at most), so a play the account has not had yet is not lost.
  - A favorite saved or removed **while an answer is on its way** is kept (`withChangesSince`): it was
    sent on its own and the answer may not show it yet.
- **Each change is sent while logged in:** a favorite with `PUT` or `DELETE /v1/me/favorites/{slug}` (only
  with a confirmed email; otherwise it stays on the device until the email is confirmed), a play with
  `POST /v1/me/recently-played/sync` and one entry. When a favorite cannot be saved in the account, the
  device puts the list back; a failed play is kept on the device.
- **Logout and account deletion empty both device lists**, so the next person on a shared device starts
  clean. The lists stay in the account.
- **Saved progress goes through the player controller.** `PlayerControllerCallbacks` has `onProgressSave`
  and `onProgressLoad`; the controller answers `progress_saved` and `progress_loaded` with what they return
  and refuses the request when there is no handler or it fails (`HostMessenger.refuse`). `GamePagePlayer`
  passes handlers only for a logged-in player with a confirmed email (`useKnownSession`, which does not
  start a session read). Visitors get the refusal: `saveProgress` gives `false` and `loadProgress` `null`.
  No progress is kept on the device.
- `features/account` owns the sync and imports `features/favorites` and `features/recently-played` through
  their index files. Those two never import the account feature: they take a "remote" (`setFavoritesRemote`,
  `setPlaysRemote`) that the account feature sets and removes.

## Consequences

- A favorite saved before the email is confirmed reaches the account when the email is confirmed in that
  tab, or at the next login; a later page load before that would replace it with the account's list.
- A player who logs out loses the device copy, not the account's lists.
- Progress needs an account with a confirmed email. The earlier note in game-player.md about progress on the
  device for visitors is replaced: an anonymous save would be lost or mixed up on a shared device.

## Alternatives considered

- **Merge the device lists on every page load:** a game removed on another device would come back from
  this one.
- **Keep progress on the device for visitors:** more code for a value the game must already treat as
  optional, and readable by the next person on the device.
- **Let `features/favorites` call the API itself:** it would need to know about sessions and email
  confirmation; the remote keeps that knowledge in the account feature.
