# 0008 — Browsers reach the API through the same origin as the page

| | |
|---|---|
| **Status** | Proposed |
| **Date** | 2026-12-04 |
| **Decided by** | Team — needs owner confirmation before Phase 1 infrastructure work |
| **Affects** | Proxy, `apps/web`, `apps/admin`, `apps/api` auth; [api-design.md](../api-design.md) |

## Context

The website and the admin panel both call one API. The spec's example layout uses a separate
`api.example.com` host. With a separate host, browser calls are cross-origin: they need CORS rules, and the
session cookie has to be shared across subdomains — which would also make an admin cookie and a player
cookie visible to more hosts than necessary.

## Decision

The reverse proxy routes `/api/*` on **each site's own host** to the API:

- `https://zappyo.com/api/…` → API
- `https://admin.zappyo.com/api/…` → the same API

Browser code always calls the relative path `/api/…`. Next.js server code calls the API directly over the
private network. In development, each Next.js app forwards `/api/*` to the local API so behaviour is the same.

Session cookies are host-only (`__Host-` prefix): the admin cookie exists only on the admin host, the player
cookie only on the public host.

## Why

- **Stronger cookie isolation.** A host-only cookie cannot be sent to, or set by, any other subdomain. The
  admin session is invisible to the public site.
- **No CORS.** Same-origin requests need no cross-origin configuration, so there is nothing to misconfigure.
- **Simpler CSRF protection.** The `Origin` header must equal the page's own origin — an easy, strict check.
- **Fewer DNS lookups and connections** for visitors.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Same-origin `/api` through the proxy (chosen) | Tightest cookies; no CORS; simple CSRF | The proxy config has one more routing rule per site |
| Separate `api.` host with CORS and a parent-domain cookie | Matches the spec's example hosts | Cookie shared across all subdomains; CORS to maintain |
| Each Next.js app proxies API calls through its own server | No proxy rule needed | Every API call takes an extra hop through Node |

## Consequences

- There is no public `api.` hostname at launch. One can be added later for outside clients without changing
  browser behaviour.
- The API must know which site a request came from (a trusted header set by the proxy) to pick the right
  session type. Admin routes are refused on the public host.
- Cloudflare must never cache `/api/*`.

## When to revisit

If outside developers or a mobile app need direct API access — add a dedicated API host with token-based
access for them, and keep browser traffic as it is.
