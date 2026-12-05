# AD-0002 — Data screens are client-rendered behind a server-side guarded layout

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `apps/admin/app`, `apps/admin/features`, `apps/admin/proxy.ts` |

## Context

Next.js App Router lets every screen choose between rendering on the server and rendering in the browser.
The public site renders on the server because it needs SEO and fast first paint. The admin panel has
different needs: no SEO at all, very interactive screens (tables with filters, long forms, drag and drop,
live build status), and strict access control.

We need one clear rule so that sixty screens are not built sixty different ways.

## Decision

1. **Access control runs on the server.** The `(panel)` layout is a server component. It loads the admin
   session from the API and redirects when there is no session, when the session still waits for the two-factor code, or (in each
   page) when the permission is missing. A request proxy file does a fast first redirect when the cookie is
   absent.
2. **Data screens run in the browser.** Tables, forms and dashboards are client components that load their
   data through the typed API client and the query cache.
3. **Page files stay thin.** A page checks the permission and renders one feature screen.

We do not use Server Actions for admin mutations. All changes go through the API client.

## Why

1. **No SEO need**, so server rendering of data brings little benefit here.
2. **Interactivity.** URL-driven tables, optimistic feedback, polling and unsaved-changes guards are simpler
   and more predictable as client code with one cache.
3. **One data path.** Every read and write goes through the same typed client to the same API, with the same
   error handling and CSRF handling. Server Actions would add a second path to secure, test and explain.
4. **Guarding on the server is still the safe choice.** A signed-out or unauthorised user never receives the
   screen's code path or data, and there is no flash of protected UI.
5. **Easy to understand.** "Guard on the server, data in the browser" fits in one sentence.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Server guard + client data screens | Simple rule, great interactivity, one data path | First load shows a skeleton before data arrives |
| Server components fetch all data, Server Actions mutate | Less client JavaScript, data on first paint | Two data paths; harder URL-table and polling patterns; CSRF and error handling duplicated |
| Fully client-side app with client-only guards | Simplest mental model | Protected UI can flash; guard depends on client code |

## Consequences

- Every data screen shows a skeleton first. Skeletons must match the final layout (see [../ui-ux.md](../ui-ux.md)).
- A server-state library is needed in the browser. See
  [AD-0007](./AD-0007-tanstack-query-for-server-state.md).
- The session (name, roles, permissions) is fetched once per navigation on the server and passed to the client.
- Heavy client libraries (TipTap, Recharts, Uppy) must be loaded lazily to keep screens fast.

## When to revisit

If first-load time of admin screens becomes a real complaint, or if a later Next.js version makes the
server-data approach clearly simpler for interactive tables.
