# FE-0032 — Browser error tracking after consent, and where the policy reports

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | The team, while building P8-FE-08 and the collecting part of P8-FE-07 |
| **Affects** | `apps/web/features/monitoring/`, `apps/web/app/layout.tsx`, `app/error.tsx`, `app/global-error.tsx`, `instrumentation.ts`, `services/api-client.ts`, `lib/config.ts`, `lib/security-headers.ts`, `proxy.ts`, `next.config.ts`; refines [decision 0031](../../decisions/0031-phase-8-production-rules.md) sections 3 and 5 and [BE-0040](../../backend/decisions/BE-0040-error-tracking-through-one-scrubbing-package.md) |

> **Changed by [FE-0034](./FE-0034-enforced-content-security-policy.md) (2026-12-17):** the policy is now
> enforced (`CONTENT_SECURITY_POLICY_REPORT_ONLY = false`); it still reports to the same address. Where this
> record says "report-only", read it as the state on the day it was written.

## Context

Decision 0031 says the website loads Sentry's browser SDK only after consent, sends nothing without
`SENTRY_DSN`, and reports CSP violations to our own API. The website's policy is still report-only and had
no reporting address; its browser calls reach the API through the website's own `/api/*` path.

## Decision

1. **The browser SDK starts only with a DSN and analytics consent.** `BrowserErrorMonitoring`, in the root
   layout inside the `ConsentProvider`, starts it when `SENTRY_DSN` is set, the consent is settled and it
   allows analytics: the same rule as Google Analytics (FE-0031). The SDK is a separate chunk, imported only
   then, so a visitor without consent never downloads it. If the consent is withdrawn on the page, the
   tracker stops (`setActiveMonitor(DISABLED_MONITOR)` and the client closes).
2. **What the browser reports**: unhandled errors and rejections (Sentry's global handlers), what the two
   error boundaries catch (`source: page-boundary` or `global-boundary`, with Next.js's digest), and every
   API contract error from `api-client.ts` (`source: api-contract`, the API path without its query and the
   API's `requestId`). The same calls on the server report to the server's tracker, started in
   `instrumentation.ts`; Next.js's `onRequestError` reports the server's render errors.
3. **One reporting function per side, shared through the global object.** Server pages, client components
   and the browser are separate bundles; `setActiveMonitor` keeps the monitor on `globalThis`, and
   `reportError` (the feature) and `captureError` (the API client) report to whichever is active, or to
   nothing.
4. **`connect-src` names Sentry's ingest host only while a DSN is set** (`ingestOriginOf(SENTRY_DSN)`); the
   admin panel's enforced policy does the same.
5. **The policy reports to `${WEB_ORIGIN}/api/v1/security/csp-reports`**, through the same path as every
   browser call: `report-uri` for browsers without the Reporting API and `report-to csp` with a
   `Reporting-Endpoints: csp="…"` header for the others, on every page and on the maintenance page. The
   policy stays report-only until the reports are reviewed (the rest of P8-FE-07).
6. **Browser source maps stay off** (`productionBrowserSourceMaps: false`, written out in both apps); CI
   uploads them to Sentry once the project exists.

## Why

- Sentry's browser SDK can keep identifiers in the browser; consent first is the rule decision 0031 set, and
  reusing the Google Analytics gate keeps one meaning of "analytics consent".
- The reporting address on our own origin needs no new `connect-src` host and no third party, and the
  reverse proxy already sends `/api/*` to the API.

## Alternatives considered

- **Starting the browser SDK for everyone and dropping events without consent.** The SDK would still load
  and could still set its identifiers. Rejected.
- **Reporting to the API's own host.** The API has no public host of its own; browsers reach it only under
  `/api`. Rejected.

## Consequences

- Browser errors of visitors who refuse analytics are not seen; server errors and contract errors on the
  server are.
- Turning the policy to enforcing later changes one flag; the reporting directives stay.
