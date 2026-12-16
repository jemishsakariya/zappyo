# FE-0016 — The website frames trusted external sites, read from the public settings every five minutes

| | |
|---|---|
| **Status** | Accepted. Since P5-FE-13 (2026-12-16) the same source also reads the enabled ad providers and consent tool (`adSources`): `createTrustedDomainsSource` and `fetchTrustedDomains` became `createCspSettingsSource` and `fetchCspSettings` ([../security.md](../security.md) section 3) |
| **Date** | 2026-12-06 |
| **Decided by** | The team, at P2-FE-08 |
| **Affects** | `apps/web/proxy.ts`, `apps/web/lib/external-frame-sources.ts`, `apps/web/services/trusted-domains.service.ts`, `PublicSettingsSchema` and `GET /v1/settings` (`apps/api/src/modules/settings`), [../security.md](../security.md) section 3, [../game-player.md](../game-player.md) section 4 |

## Context

An external game (Method C) runs in a frame of its own site. The website's Content Security Policy allows
frames only from the hosts in `frame-src`, so those sites must be in it. Which sites are allowed is not
code: admins keep the trusted external domains list (settings group `games`,
[../../backend/game-pipeline.md](../../backend/game-pipeline.md) section 12), and the API refuses a game
URL whose host is not on it. The policy is written by `proxy.ts` for every page, before the page renders,
so it cannot wait for the game's own data.

## Decision

- `GET /v1/settings` also gives `trustedExternalDomains`. The list is not secret: the policy header shows
  it to every visitor anyway. An answer without it (one cached before the field existed) reads as an empty
  list.
- `proxy.ts` adds `https://{domain}` and `https://*.{domain}` for each domain to `frame-src`, the same
  domain-and-subdomains rule as the API's check. A value that is not a plain domain name is left out, as it
  goes into a header.
- The proxy reads the list through a cache in its own process (`createTrustedDomainsSource`): one request
  to the API every five minutes (the API's own `max-age` for public settings), shared by the pages that ask
  at the same time, with a two-second limit. When the API cannot be read, the last list is kept until the
  next try; before the first answer, the list is empty, so no external site can be framed.

## Why

- One list, kept by admins in one place, decides both which URLs the API accepts and which frames the
  browser allows.
- A page pays for an API call at most once per five minutes, and a down API slows one page per period.
- Failing closed: without the list, external games do not load, and the browser reports the blocked frame
  as a CSP violation. Nothing else is framed.

## Other options

| Option | Why not |
|---|---|
| A per-game policy with only that game's origin | The policy is written before the page knows the game; the game page would need its own API call in the proxy on every visit. |
| The list as an environment variable | Every new trusted domain would need a deploy, and the list could drift from the one the API checks. |
| Allow any `https:` frame | Any site could be framed if a game record were ever wrong; `frame-src` is a second line of defence. |
| The Next.js data cache with the `settings` tag | The proxy runs outside a page render; a plain in-process cache is simple and testable. |

## Consequences

- A domain an admin adds can take up to five minutes to reach the website's policy; one removed keeps
  being framed for at most as long. The admin panel's settings page says so (P2-AD-14).
- The website's tests run with the seeded empty list; the browser test in P2-FE-15 that plays an external
  game saves a trusted domain first.
