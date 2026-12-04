# AD-0001 — The admin panel is a separate Next.js app on its own subdomain

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (tech stack sheet) |
| **Affects** | `apps/admin`, `infrastructure/proxy`, [../security.md](../security.md) |

## Context

Zappyo needs an admin panel that controls the whole platform. It could be built as a section of the public
website (`/admin`) or as its own application. The admin panel is the most sensitive part of the system, and
the public website runs third-party ad code.

## Decision

The admin panel is its **own Next.js 16 app** (`apps/admin`), deployed on its **own subdomain** (for example
`admin.<site domain>`). It shares packages (`ui`, `validation`, `utilities`) with the public site but no
routes, no bundle and no login.

Rules that follow:

- The admin session cookie is set only on the admin site.
- The admin app never includes ad, analytics or other third-party scripts.
- Nothing in `apps/web` imports from `apps/admin` or the other way round.

## Why

1. **Isolation.** A script problem on the public site (for example from an ad) cannot reach admin cookies or
   admin pages, because they are a different origin.
2. **A strict security policy is possible.** The public site must allow ad providers in its content security
   policy. The admin app can forbid every third party.
3. **Independent deploys.** An admin change cannot break the public site's performance or SEO, and the
   reverse.
4. **Smaller public bundle.** Tables, editors, charts and upload code never ship to players.
5. The owner's tech stack sheet states it directly.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Separate app on its own subdomain | Strong isolation, strict CSP, independent deploys | Two apps to build and deploy; shared code must live in packages |
| `/admin` section inside the public app | One app | Shares origin and cookies with ad-serving pages; weaker CSP; admin code risks leaking into public bundles |
| A non-Next admin (plain React SPA) | Simple hosting | A second framework to learn; no server-side route guard; loses shared Next conventions |

## Consequences

- Shared components and schemas must be in `packages/`, which keeps them reusable and clean.
- The reverse proxy needs a route for the admin host, including `/api/*` to the API
  ([decision 0008](../../decisions/0008-same-origin-api-through-the-proxy.md)).
- The admin host can get extra protection at the firewall without touching the public site.
- Two Next.js apps must stay on the same framework version.

## When to revisit

Only if maintaining two apps becomes a real burden for the team, which is unlikely while they share packages.
