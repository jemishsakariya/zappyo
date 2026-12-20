# 0016 — Serve games from subdomains of the main domain, under `play.zappyo.games`

| | |
|---|---|
| **Status** | Superseded in part by [0039](./0039-game-hosts-one-label-under-zappyo-games.md) (2026-12-19): the `play.` level, the Public Suffix List entry and the certificate consequence. Rules 4 and 5 stay in force |
| **Date** | 2026-12-05 |
| **Decided by** | Owner (use a subdomain of the main domain); the team chose the name `play.zappyo.games` and the protections below |
| **Supersedes** | [0005](./0005-game-isolation-subdomain-per-game.md) |
| **Affects** | Proxy, Cloudflare, DNS, `apps/api` cookies and CSRF, `packages/game-adapters`, the admin preview; [security.md](../security.md), [architecture.md](../architecture.md), [deployment.md](../deployment.md) |

> **Update 2026-12-19 ([decision 0039](./0039-game-hosts-one-label-under-zappyo-games.md)).** On
> Cloudflare's free plan the owner moved every host one label under `zappyo.games`: games are now
> `{gameKey}.zappyo.games` and previews `preview-{gameKey}.zappyo.games`, because the free certificate does
> not cover `*.play.zappyo.games`. Rules 1–3 below now read with `zappyo.games` in place of
> `play.zappyo.games`; rule 6 (the Public Suffix List entry) is withdrawn, as no entry is possible for
> one-label hosts. Rules 4 and 5 are unchanged and are now the whole defence. The text below is kept as it
> was decided.

## Context

[Decision 0005](./0005-game-isolation-subdomain-per-game.md) served games from a separately registered
domain. The owner does not want the tech stack sheet's example name, and on 2026-12-05 decided that games
should use a subdomain of the main domain, `zappyo.games`, instead of a second domain.

A game is still JavaScript written by someone else. The goals of 0005 stay the same: a game must not read
our cookies or pages, must not act as the visitor or the admin, and must not read another game's saved data.

## Decision

1. Games are served under **`play.zappyo.games`**. In production `GAME_DOMAIN=play.zappyo.games`. The name
   is configuration and never appears in code. Local development keeps `games.localhost:8080`.
2. **Each game gets its own host**: `{gameKey}.play.zappyo.games`. (Unchanged from 0005.)
3. Unpublished builds are reachable only on `preview-{gameKey}.play.zappyo.games`, with a short-lived signed
   token. (Unchanged from 0005.)
4. The game always runs inside a sandboxed iframe on the game page. (Unchanged from 0005.)
5. Because game hosts are now the **same site** as `zappyo.games` and `admin.zappyo.games`, these
   protections are required. Each one has an automated test.
   1. **Our cookies are `__Host-` cookies only**: host-only, `Secure`, `HttpOnly`, `Path=/`. Zappyo never
      sets a cookie with a `Domain` attribute. The API reads only its own cookie names and ignores every
      other cookie.
   2. **`SameSite` is never counted as protection against request forgery.** Every state-changing request
      must carry an `Origin` header that exactly equals the host's own origin (a missing `Origin` is
      refused). Requests with a session must also carry the `X-CSRF-Token` header. `GET` never changes
      anything.
   3. **API responses send `Cross-Origin-Resource-Policy: same-origin`**, so a game cannot load them as an
      image, script or other resource.
   4. The website and the admin panel **never set `document.domain`**, and send `Origin-Agent-Cluster: ?1`.
   5. **No cookie is set on a game host** except the short-lived preview cookie, which is host-only on that
      one preview host. *Update (P8-PL-09, 2026-12-17):* the preview cookie was never built; the preview
      token travels in the path instead (P2-BE-19, [BE-0007](../backend/decisions/BE-0007-proxy-served-game-files-and-preview-token.md)),
      so no game or preview host sets any cookie. `infrastructure/proxy/test/proxy.integration.test.ts`
      proves it.
   6. **Before launch, apply to add `play.zappyo.games` to the [Public Suffix List](https://publicsuffix.org/)**
      (Phase 8, P8-PL-09). Browsers use that list to decide what a "site" is. Once browsers ship the entry,
      each game host counts as its own site again, which brings back the separation of 0005 for `SameSite`
      and process isolation, and stops games from setting cookies for `zappyo.games`. Acceptance is not
      guaranteed and can take months, so nothing above may be relaxed because of it.

## Why

- **The owner's choice.** One domain to register, renew and manage.
- **Isolation by origin still holds.** Each game host is its own origin. A game cannot read our pages, our
  cookies (they are host-only and HTTP-only), our local storage, or another game's storage.
  `allow-same-origin` on the iframe stays safe because the game's origin is never the website's origin.
- **Request forgery is stopped by the exact `Origin` check and the CSRF token**, which do not depend on the
  site boundary.
- **A side benefit.** To the browser a game iframe is now first-party, so game saves in local storage and
  IndexedDB are not partitioned or blocked as third-party storage, and the preview cookie of
  [BE-0007](../backend/decisions/BE-0007-proxy-served-game-files-and-preview-token.md) is a first-party
  cookie (the preview later used a path token instead; see rule 5).
- **The team's view, for the record:** a separately registered domain is the stronger option. The subdomain
  is workable with the protections above, and the Public Suffix List entry closes most of the gap.

## What we give up — risks for the owner to confirm

The owner chose the subdomain; these are the risks it brings, listed so the owner can confirm them.

| Risk | Why it happens | What limits it |
|---|---|---|
| A game can make requests to our hosts that carry the visitor's cookie, or the admin's cookie during a preview | The browser sends `SameSite=Lax` cookies with same-site requests | The `Origin` check and the CSRF token refuse them. Tested for the public API and the admin API |
| A game can read cookies that third-party scripts (ads, the consent tool) set for the whole of `zappyo.games` | A cookie set for `zappyo.games` is sent to, and readable on, every subdomain | Zappyo itself never sets such cookies. Games are reviewed before publishing and can be disabled at once |
| A game can set cookies for `zappyo.games` ("cookie tossing"): for example, many large cookies so the visitor's requests to the site fail, or a fake consent cookie | Subdomains may set cookies for their parent domain | Our own cookies use the `__Host-` prefix, which a subdomain cannot set or overwrite. The API ignores unknown cookies. Emergency disable switch. The Public Suffix List entry stops it |
| Games may share a browser process with our pages more often | Browsers isolate processes by site | Our pages hold no secrets a game could use: tokens never go to games, cookies are HTTP-only, and `Origin-Agent-Cluster` is sent |
| A malicious game could get a browser safety warning that also hits `zappyo.games` | Warnings can apply to a whole domain | Malware scan, review before publishing, the report form and the emergency disable switch |
| Moving games to another domain after launch wipes the saves players keep in their browsers | Saved data belongs to the origin | Revisit before launch if needed; after launch treat a move as costly |

## Options we considered

| Option | Good | Bad |
|---|---|---|
| A separately registered domain ([0005](./0005-game-isolation-subdomain-per-game.md)) | Strongest isolation | A second domain to buy and manage; the owner prefers one domain |
| `{gameKey}.play.zappyo.games` (chosen) | One domain; games live in their own zone, which can get its own Public Suffix List entry; same pattern as local development | Needs a wildcard certificate one level deeper (see Consequences) |
| `{gameKey}.zappyo.games` directly | The free one-level certificate covers it | Games mixed with `admin`, `assets` and `www` in one namespace; no clean Public Suffix List entry is possible |
| Paths on `zappyo.games` | No extra DNS | Games would share the website's origin. Unacceptable |

## Consequences

- DNS has a wildcard record `*.play.zappyo.games`, proxied through Cloudflare. Preview hosts match it too.
- **Certificate:** Cloudflare's free edge certificate covers only `zappyo.games` and `*.zappyo.games`. A
  certificate for `*.play.zappyo.games` needs Cloudflare's paid Advanced Certificate Manager or an
  equivalent. Check the price when the hosting is chosen (Phase 8).
- The code does not change: it already builds every game URL from `GAME_DOMAIN`.
- Phase 1 tests: a request with a valid session cookie but a game-host `Origin` is refused; a cookie with
  our cookie name but without the `__Host-` prefix is ignored.
- Phase 2 tests: a previewed game's request to the admin API, with the admin cookie attached, is refused.
- Local development mimics this with `{gameKey}.games.localhost`.

## When to revisit

If the Public Suffix List entry is refused, if a real incident shows the shared site is a problem, or
before launch if the owner wants a separate domain after all — moving after launch wipes players' saves.
