# BE-0040 — Error tracking through one scrubbing package, `@zappyo/monitoring`

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team, while building P8-PL-08, P8-BE-12 and P8-FE-08 |
| **Affects** | `packages/monitoring`, `packages/config/eslint` (the `monitoring-package` kind), `apps/api` (config, error handler, `main.ts`), `apps/worker` (config, runtime, `main.ts`, `run-job.ts`), `apps/web` and `apps/admin` (config, `instrumentation.ts`, error boundaries, browser start), `infrastructure/docker/*.Dockerfile` (`SENTRY_RELEASE`), [../../tech-stack.md](../../tech-stack.md), [../../folder-structure.md](../../folder-structure.md), [../../deployment.md](../../deployment.md) section 10, [../../security.md](../../security.md); refines [decision 0031](../../decisions/0031-phase-8-production-rules.md) section 5 |

## Context

Decision 0031 chose hosted Sentry for errors only, with one shared scrubber, Sentry's own IP collection
off, the release, environment and request or job id on every event, and nothing sent without `SENTRY_DSN`.
Four apps report: two Node.js servers (API, worker), two Next.js apps (website, admin panel) with a server
and a browser side each. Three things in the current Sentry SDK (11.27.0) shape how:

- `sendDefaultPii` no longer exists. Its place is `dataCollection`, whose defaults collect user details,
  cookies, headers and query strings unless told otherwise.
- `@sentry/node`'s `init()` reads `SENTRY_DSN`, `SENTRY_TRACES_SAMPLE_RATE` and `SENTRY_DEBUG` straight
  from `process.env`, patches Node.js modules for tracing and installs global handlers. Our rule is that
  only the config module reads `process.env`.
- `@sentry/nextjs` wraps the Next.js build with Sentry's bundler plugins, adds rollup and the Bun and Deno
  SDKs as dependencies, and uploads source maps during `next build`.

## Decision

1. **One package, `packages/monitoring` (`@zappyo/monitoring`), is the only code that imports `@sentry/*`**
   (an ESLint rule; the package's own kind is `monitoring-package`, which also keeps it from importing our
   other packages). Its entry points:
   - `.`: `ErrorMonitor` (the interface every app reports through: `captureError`, `captureEvent` for a
     named event, `flush`, `close`), `DISABLED_MONITOR`, the scrubber, `checkMonitoringConfig` and the DSN
     helpers. It loads no SDK code, so client components and the edge runtime may import it.
   - `./node`: `createNodeMonitor`, for the API, the worker and both Next.js servers.
   - `./browser`: `startBrowserMonitoring`, for the two browser sides, loaded on demand.
   - `./testing`: `createRecordingTransport`, a transport that keeps every envelope in memory.
2. **The scrubber runs as `beforeSend` on every event, server and browser.** It drops `user`, breadcrumbs,
   the request's cookies, query string, body and environment, and frame variables; keeps only the headers
   `accept`, `content-length`, `content-type`, `user-agent` and `x-request-id`; cuts the query and fragment
   from every address; replaces email addresses with `[email]`, IPv4 and IPv6 addresses with `[ip]`, and
   `password=…`-style text with `[removed]`; and removes the value of every key that looks sensitive
   (`authorization`, `cookie`, `password`, `token`, `secret`, `totp`, `apikey`, `session`, `csrf`,
   `credential`, `privatekey`, `email`, and address keys such as `ip` or `x-forwarded-for`). The API's
   logger redaction list is a subset; a unit test keeps it so.
3. **`dataCollection` collects nothing personal**: no user info (so no IP address is added), no cookies, request headers only from the short list, no bodies, no query strings,
   no stack-frame variables. No `tracesSampleRate`, no tracing or replay integration, no breadcrumbs, no
   client reports.
4. **Node.js servers get their own client and scope, not Sentry's global `init()`.** `createNodeMonitor`
   builds a `NodeClient` with the DSN from our config, the linked-errors integration only (a thrown error's
   `cause` chain), no server name and no runtime instrumentation, and a scope of its own tagged with the app
   (`service`: `api`, `worker`, `web`, `admin`). Each report is made on a copy of that scope, so one
   request's tags never reach another's report. Nothing is patched; reports are made only where our code
   calls the monitor.
5. **Where each app reports.** API: the central error handler, for every `5xx` except maintenance mode,
   tagged with `requestId`, the route's pattern (never the address), the method, status and code; a failed
   start. Worker: the runtime's `failed` event, only when BullMQ will not run the job again (its last
   attempt, or an `UnrecoverableError`), tagged with `jobId`, `jobName`, `queue`, `attempts` and the
   `requestId` of the request that added it; `run-job` failures; the operations health check's named events
   (BE-0041). Website and admin servers: Next.js's `onRequestError` (route pattern, route type, digest).
   Browsers: see FE-0032; the admin panel starts its browser SDK whenever a DSN is set (staff only), and its
   `global-error.tsx` reports what it catches.
6. **No `@sentry/nextjs`.** The two Next.js apps use `@sentry/node` on the server (started in
   `instrumentation.ts`, Node.js runtime only) and `@sentry/browser` in the browser, through the package.
   Their builds stay free of Sentry's bundler plugins, and browser source maps stay off
   (`productionBrowserSourceMaps: false` in both `next.config.ts`).
7. **Configuration**: `SENTRY_DSN` (checked: `https://<key>@<host>/<project id>`, no secret part),
   `SENTRY_ENVIRONMENT` (a lowercase name; default the app's `NODE_ENV`, so staging, which runs with
   `NODE_ENV=production`, sets `staging`) and `SENTRY_RELEASE`, read by each
   app's config module through `checkMonitoringConfig`; a wrong value stops the app at start, naming the
   variable and never its value. The Dockerfiles take `--build-arg SENTRY_RELEASE=<commit>` and set it in the
   image. No DSN gives `DISABLED_MONITOR`: no client is made and no connection is opened.

## Why

- One package means one scrubber and one set of options for four apps; a fifth reporter cannot forget it,
  because nothing else may import Sentry.
- Our own client and scope keep `process.env` in the config modules, avoid patching Node.js modules for
  tracing we do not want, and make the "no DSN, nothing sent" rule a plain `if` that tests can see.
- `@sentry/nextjs` mainly adds tracing, replay and build-time source-map upload; we want none of the first
  two, and the upload belongs in CI with the Sentry project's token (a Blocked row until the owner's Sentry
  project exists).

## Alternatives considered

- **`@sentry/nextjs` in the two Next.js apps.** More automatic, but it changes the build, brings many
  dependencies and expects its own `sentry.*.config.ts` files reading the environment. Rejected.
- **Sentry's global `init()` in the API and worker.** Simpler code, but it reads the environment itself and
  instruments modules. Rejected.
- **Scrubbing in each app.** Four copies to keep in step. Rejected.

## Consequences

- `@sentry/node` depends on `@opentelemetry/api`; pnpm now also resolves it as the optional peer of Next.js
  and Vitest. Nothing registers a tracer, so it does nothing.
- The real check — a forced error reaching the owner's Sentry project within a minute — waits for the DSN
  (Blocked rows in the Phase 8 plans). Locally the recording transport proves what would be sent.
- A new place that reports calls `captureError` or `captureEvent` and needs nothing else.

## When to revisit

If performance tracing is ever wanted (it needs its own decision and a privacy check), or if source-map
upload from CI turns out to need `@sentry/nextjs`'s build step.
