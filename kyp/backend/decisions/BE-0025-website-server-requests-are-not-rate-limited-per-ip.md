# BE-0025 — The website server's own requests are not counted per IP

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-16, after the website's browser tests hit `429` in CI |
| **Affects** | `apps/api/src/common/rate-limit/rate-limit-hook.ts`, `common/http/internal-caller.ts`, the API config (`API_WEBSITE_SECRET`), the website's API client (`services/api-client.ts`, `api-base-url.server.ts`, `lib/config.ts`), [../security.md](../security.md) section 2, [../../deployment.md](../../deployment.md) |

## Context

Every public route counts against `global-public`, 300 requests a minute per IP. The website renders its
pages on its own server, which calls the API over the private network: every visitor's page render arrives
from the same address. With Phase 3's list pages the website's browser tests used up that budget and got
`429` (shown as `500` pages); in production the whole site would share one visitor's budget. Search pages
rendered on the server also share the `search` bucket.

## Decision

- The website's server sends **`X-Website-Secret`** with every API request it makes itself, from
  `API_WEBSITE_SECRET` (at least 32 characters, the same value on the API and the website). The value lives
  only in server code (`api-base-url.server.ts`, which is `server-only`); the browser's requests never
  carry it.
- The API compares it in constant time (`isWebsiteServer`). A request with the right value is **not counted
  in any IP bucket** (`global-public` and route buckets such as `search`). Nothing else changes for it: it
  gets no other permission, and `/internal/*` still needs `X-Internal-Secret`.
- `API_WEBSITE_SECRET` is **required in production** by the API. Elsewhere it is optional: without it no
  request is exempt. The website sends nothing when it is not set. `.env.example` has a development value.
- Visitors' own browser requests (`/api/*` through the reverse proxy, with their address from
  `X-Forwarded-For`) are still counted per visitor, as before.

## Why

- Rate limits protect the API from one client. The website's server is not one client; it is every visitor.
- Forwarding each visitor's address from the website would make every page depend on the request headers,
  which turns off Next.js caching of server reads, and cached reads (made without a visitor) would still
  share one address.
- A separate secret, not `API_INTERNAL_SECRET`, keeps the website from being able to call `/internal/*`.

## Consequences

- Abuse through the website's pages is limited by the reverse proxy in front of the website (and the
  website's own caching), not by the API's per-IP buckets.
- A leaked `API_WEBSITE_SECRET` lets its holder skip the API's per-IP limits until it is changed; change it
  on the API and the website together, like the other shared secrets.
- The browser tests no longer depend on how many pages the suite renders a minute.

## Alternatives considered

| Option | Why not |
|---|---|
| Raise `global-public` | Raises every visitor's limit and still fails as traffic grows |
| Exempt the website's network address | Depends on the network layout; local development and tests have the website and the browser on one address |
| Reuse `API_INTERNAL_SECRET` | Would let the website call `/internal/*` |
| Forward the visitor's IP from the website | Makes every page dynamic; cached reads still come from one address |
