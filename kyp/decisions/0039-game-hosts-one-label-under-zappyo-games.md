# 0039 — Every host one label under `zappyo.games`: games at `{gameKey}.zappyo.games`, on Cloudflare's free certificate

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-19 |
| **Decided by** | Owner (one domain, no paid certificate, no nested names, the game's ID in its host name); the team chose the staging names, the key letters and the checks below |
| **Supersedes** | [0016](./0016-game-hosts-under-play-zappyo-games.md) rules 1–3 (the `play.` level), rule 6 (the Public Suffix List entry) and its certificate consequence. 0016 rules 4 and 5 (the protections) stay in force unchanged |
| **Affects** | `docker-compose.prod.yml`, `infrastructure/proxy/production/zappyo.conf.template`, `infrastructure/production/production.env.example`, `apps/api` (`GAME_KEY_PREFIX`), Cloudflare DNS, certificates and rules, the production-stack check, the outside-access checks; [architecture.md](../architecture.md), [deployment.md](../deployment.md), [security.md](../security.md), [infrastructure/cloudflare/README.md](../../infrastructure/cloudflare/README.md) |

## Context

[Decision 0016](./0016-game-hosts-under-play-zappyo-games.md) put games at `{gameKey}.play.zappyo.games`,
and staging at `staging.zappyo.games` with its games at `{gameKey}.play.staging.zappyo.games`. The owner
chose Cloudflare's free plan ([0038](./0038-owner-launch-answers.md) point 3). Its Universal certificate
covers `zappyo.games` and `*.zappyo.games` only, and a wildcard covers exactly one label, so none of those
deeper names would get a certificate at the edge without Advanced Certificate Manager, which is paid.

On 2026-12-19 the owner decided: no second domain, no paid certificate; every host stays under
`zappyo.games`, with no nested names such as `{game}.play.zappyo.games`; the main website on `zappyo.games`,
the admin panel on `admin.zappyo.games`, staging on `staging.zappyo.games`; and each game on a host of its
own named by the game's ID (the owner first picked the slug, then chose the ID instead).

## Decision

1. **Every production host is one label under `zappyo.games`**, so the free Universal certificate covers
   all of them:

   | Host | What it serves |
   |---|---|
   | `zappyo.games` | The website; `/api/*` goes to the API |
   | `www.zappyo.games` | Sends visitors to `zappyo.games` |
   | `admin.zappyo.games` | The admin panel; `/api/*` goes to the API |
   | `assets.zappyo.games` | Media files |
   | `uploads.zappyo.games` | Signed uploads to quarantine |
   | `{gameKey}.zappyo.games` | One published game's files, one host and so one origin per game |
   | `preview-{gameKey}.zappyo.games` | A private preview, with a token in the path |

2. **The game's host name is its game key, not its slug.** The key is random, never changes, and is what
   the storage path and the origin check already use (`g7k2m9xq4p.zappyo.games`). A slug can change, would
   move the game to a new origin and wipe players' saves, and could collide with `admin`, `assets` or a
   future host. In production `GAME_DOMAIN=zappyo.games`.
3. **Game keys start with a letter that names the stack**: `g` in production and `s` on staging
   (`GAME_KEY_PREFIX`, read by the API for new games and submission previews). Nothing is deployed yet,
   so every production key will start with `g`; older keys exist only in local and test databases. The
   production proxy answers only game hosts whose key starts with its own letter.
4. **Staging is one label deep too**, on the same registered domain and the same free certificate:
   `staging.zappyo.games` (website), `staging-www.`, `staging-admin.`, `staging-assets.`,
   `staging-uploads.zappyo.games`, and games at `s{…}.zappyo.games` and `preview-s{…}.zappyo.games`.
   Every staging name starts with `s`; **no production host name may ever start with `s`**. One
   Cloudflare Origin Rule, `starts_with(http.host, "s") or starts_with(http.host, "preview-s")`, sends
   all of staging to the staging proxy's port (8443).
5. **DNS:** one proxied wildcard record `*.zappyo.games` for the game and preview hosts (and any other
   one-label name), plus the named records. A name two labels deep has no certificate and no server
   block: the proxy refuses its TLS handshake.
6. **No Public Suffix List entry is possible** for the game hosts: listing `zappyo.games` would cut the
   website off from its own admin and asset hosts. 0016 rule 6 is withdrawn, and the risks it was meant
   to shrink become permanent (below).
7. **0016 rule 5 stays exactly as it is**, and is now the only line between a game and our hosts:
   `__Host-` cookies only, never a `Domain` attribute; the exact `Origin` check and the CSRF token on
   every state-changing request; `Cross-Origin-Resource-Policy: same-origin` on API answers;
   `Origin-Agent-Cluster: ?1`; no cookie set on any game or preview host.
8. The website's CSP `frame-src` for hosted games becomes `https://*.zappyo.games`. It also matches the
   admin, assets and upload hosts, which is harmless: the admin panel refuses every frame
   (`frame-ancestors 'none'`), and the other two serve no pages.

## Why

- **Free, and one domain.** The owner's two constraints; the Universal certificate covers every host.
- **Isolation by origin is unchanged.** Each game is still its own origin; a game still cannot read our
  pages, cookies or storage, or another game's storage. Whether games sit under `play.` never changed the
  origin rules, only the site rules, and 0016 already treated games as the same site.
- **The key, not the slug:** stable origins (saves survive a rename), no collisions with named hosts, and
  no change to the storage layout or the origin check.
- **Key letters instead of a staging subdomain:** they keep staging inside the free certificate and let
  one free-plan Origin Rule route it (`starts_with`; `matches` regular expressions are not on the free plan).

## What we give up

| Risk | Why | What limits it |
|---|---|---|
| Games share a site with our hosts for good | No Public Suffix List entry is possible | 0016 rule 5, proved by the checks below |
| A game can set cookies for `zappyo.games` ("cookie tossing") | Subdomains may set cookies for their parent | `__Host-` cookies cannot be set or overwritten from a subdomain; the API ignores unknown cookies; review before publishing; the emergency disable switch |
| A game can read cookies that third-party scripts (Cookiebot, ads later) set for the whole domain | Such cookies reach every subdomain | They hold consent choices, not credentials; review before publishing |
| Games may share a browser process with our pages | Browsers isolate processes by site | No secrets in our pages; `Origin-Agent-Cluster`; HTTP-only cookies |
| The CSP `frame-src` wildcard also matches our own named hosts | One wildcard covers all one-label names | The admin panel refuses framing; assets and uploads serve no pages |
| A future production host starting with `s` would be routed to staging | The Origin Rule routes by first letter | The rule is written here, in the proxy template and in a unit test that fails on such a name |
| Moving games later wipes players' saves | Saved data belongs to the origin | Decide now; this is the launch layout |

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Keep `{gameKey}.play.zappyo.games` and pay for Advanced Certificate Manager | A clean Public Suffix List entry stays possible | A monthly cost the owner refused |
| A separate game domain ([0005](./0005-game-isolation-subdomain-per-game.md)) | Strongest isolation | A second domain to buy; the owner refused |
| `{slug}.zappyo.games` | Readable names | Renames move origins and wipe saves; collisions with named hosts; the owner changed to the ID |
| `{gameKey}.zappyo.games` (chosen) | Free certificate; stable origins; no code change to game URLs | Same site as our hosts for good (above) |

## Consequences

- `docker-compose.prod.yml` reads `ZAPPYO_SITE_HOST`, `ZAPPYO_HOST_PREFIX` and `GAME_KEY_PREFIX` besides
  `ZAPPYO_DOMAIN` (now always the registered domain); `GAME_DOMAIN` and `PROXY_GAME_DOMAIN` are
  `ZAPPYO_DOMAIN` itself. Staging's environment file sets the three to `staging.zappyo.games`,
  `staging-` and `s`.
- The origin certificate on the server (a Cloudflare Origin CA certificate) names `zappyo.games` and
  `*.zappyo.games`; one certificate serves production and staging.
- Checks, run by CI on every push (`pnpm prod:check`, job "Production stack check"):
  the stack's test certificate names only `domain` and `*.domain`, so every request proves the
  one-level wildcard covers its host; `tests/outside-access/src/game-isolation.outside.test.ts`
  (certificate on game and preview hosts, deeper names refused at the handshake, no website, admin or
  API path on a game host, one game's files not served on another game's host, no CORS for a game
  origin, logins from a game origin refused, the admin panel never framed);
  `player-access.outside.test.ts` (the session cookie is `__Host-`, `Secure`, `Path=/`, no `Domain`).
  `scripts/src/proxy/production-hosts.test.ts` fills the proxy template with production and staging
  values and checks which server block answers each name, and that no production name starts with `s`.
- Local development keeps `{gameKey}.games.localhost:8080`; only the production template changed shape.
- Nothing has been deployed yet, so no game, save or link moves.

## When to revisit

If the owner later pays for Advanced Certificate Manager or a second domain, and wants the stronger site
separation (and a Public Suffix List entry) before many players have saves; or if an incident shows the
shared site is a problem.
