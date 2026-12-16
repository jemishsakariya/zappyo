# FE-0028 — The proxy writes the maintenance page itself

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | The team, at P4-FE-13 |
| **Affects** | `apps/web/proxy.ts`, `apps/web/lib/maintenance.ts`, `lib/maintenance-page.ts`, `lib/settings-source.ts`, `lib/tokens/maintenance-colors.ts`, `services/maintenance.service.ts`; [../routing-and-rendering.md](../routing-and-rendering.md) section 8, [../security.md](../security.md) section 3 |

## Context

While maintenance mode is on, every visitor page must answer `503` with `Retry-After`, never be cached, and
show a simple branded page that needs no data (decision [0025](../../decisions/0025-phase-4-seo-and-content-rules.md)
point 5). A Next.js page cannot do that: every page renders inside the root layout, which reads the
settings, menus and categories from the API (closed in maintenance), and a page cannot choose its status
code. A rewrite from the proxy to a page keeps the page's status. The proxy already reads `/v1/settings`
through an in-memory cache for the trusted external domains.

## Decision

- **The proxy answers.** `proxy.ts` reads the switch through the same kind of in-memory cache as the
  trusted domains (`createSettingsSource`, now shared), with its own lifetime of 30 seconds
  (`MAINTENANCE_MAX_AGE_MS`), so `WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS` keeps its meaning. When the switch is
  on, every path the proxy sees, except `/internal/*` and the page's logo, gets the maintenance page:
  `503`, `Retry-After` from the setting, `Cache-Control: no-store`, the request's CSP.
- **The page is one HTML string** (`maintenancePageHtml`): the built-in logo from `public/brand`, the site
  name, the admin's message (or a default), escaped, and one `<style>` with the request's nonce. It uses the
  dark theme's colours; because it cannot load the site's stylesheet, they are copied in
  `lib/tokens/maintenance-colors.ts`, and a unit test keeps them equal to `tokens.css`.
- **Failing to read the switch never closes the site.** Until the API has answered, the site is open;
  after that the last answer is kept until the next read, as the API's own check does.

## Consequences

- Turning maintenance on or off reaches the website within 30 seconds; the API's routes close at once.
- `robots.txt`, the sitemaps and every page answer the same `503` page from the proxy; their own `503`
  answers stay for an API that fails outside maintenance.
- The page uses system fonts (the self-hosted fonts are build files the proxy cannot name), and no
  uploaded logo (it would be read from the media host, which needs no API but is a second dependency).
