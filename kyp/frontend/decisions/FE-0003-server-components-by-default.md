# FE-0003 — Server components by default, with small client islands

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `apps/web`, [conventions.md](../conventions.md), [routing-and-rendering.md](../routing-and-rendering.md) |

## Context

The spec forbids a client-side-only site: game descriptions, categories, navigation and blog content must
be in server-rendered HTML, and the site must reach good Core Web Vitals. The tech stack is Next.js 16 with
the App Router and React 19. The prototype, by contrast, renders everything in the browser.

Some parts of the site depend on the visitor or the device and cannot be rendered on the server: the game
player, favorites, recently played, the theme toggle, the sidebar toggle, the search box, votes.

## Decision

Every component is a React server component unless it needs state, effects, a browser API or a real event
handler. Those parts are written as small client components ("islands") placed as low in the tree as
possible. Pages and layouts are always server components.

Rules that follow:

1. Public pages are statically rendered and refreshed on demand through cache tags. They never read cookies
   during rendering.
2. Visitor-specific data is loaded in the browser by an island after the page is shown, and reserves its
   space.
3. All data goes through the typed service layer; server components call it over the private network,
   islands call it through same-origin `/api`.
4. `'use client'` is never added to a page, a layout or a whole feature folder.

## Why

- It satisfies the SEO requirement by construction: the content is in the HTML.
- Less JavaScript reaches the browser, which helps LCP and INP.
- Static pages behind the CDN keep the server from becoming a bottleneck under load.
- Keeping pages cookie-free keeps them cacheable for everyone.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Server components + islands (chosen) | Best SEO and speed; cacheable | Needs discipline about what is client code; visitor data appears a moment after the page |
| Client-rendered pages with a data library | Familiar; simple mental model | Fails the SEO requirement; more JavaScript; slower |
| Server-render per request with cookies (personalised HTML) | Favorites and login state in the first HTML | Pages cannot be cached; server load grows with traffic |

## Consequences

- Islands must handle their own loading state and must not cause layout shift.
- The logged-in state in the header appears after hydration; the space for it is reserved.
- Developers need the rule list in [conventions.md](../conventions.md) to decide server or client.
- The exact Next.js 16 caching API for "static with on-demand refresh" is chosen in Phase 1 and recorded in
  [routing-and-rendering.md](../routing-and-rendering.md).

## When to revisit

If personalisation (for example "recommended for you" in the first HTML) becomes a core requirement, or if
the framework's caching model changes in a way that makes this split harder than the alternatives.
