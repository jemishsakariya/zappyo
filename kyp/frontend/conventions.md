# Frontend Conventions

Rules for writing frontend code in Zappyo. Read the root [../conventions.md](../conventions.md) first; this
file only adds what is special to the public website and its packages.

## 1. Server components first

- Every component is a **server component** unless it has a reason not to be.
- A component becomes a **client component** (`'use client'`) only when it needs one of these:
  - state or effects (`useState`, `useEffect`);
  - a browser API (`localStorage`, fullscreen, `postMessage`, clipboard, media queries);
  - an event handler that does more than follow a link or submit a form.
- Keep client components small and low in the tree. A page is a server component that contains a few
  client "islands" (the player, the heart button, the sidebar toggle, the theme toggle, the search box).
- Never put `'use client'` on a page, a layout or a whole feature to "make an error go away".
- Server components pass plain, serialisable data to client components. Never pass functions or big
  objects the client does not use.

See [decisions/FE-0003-server-components-by-default.md](./decisions/FE-0003-server-components-by-default.md).

## 2. Data fetching

- **One API client.** `apps/web/services/api-client.ts` is the only file that calls `fetch`. It adds the
  base URL, sends cookies when needed, checks the response with the shared Zod schema, and turns API errors
  into typed errors.
- **One service file per API resource** (`games.service.ts`, `categories.service.ts`). Components call
  services, never the client directly, and never `fetch`.
- **Server side:** server components call services, which reach the API over the private network.
- **Browser side:** client components call the same services, which reach the API at same-origin `/api/*`,
  from an effect or an event handler, never while rendering (the browser base URL refuses to run on the
  server). The `#api-base-url` import in `package.json` picks the server or browser file, so the
  server-only config never reaches a browser bundle.
- **Errors:** services throw the typed errors of `services/api-errors.ts` (`ApiNotFoundError`,
  `ApiUnavailableError`, … with `code` and `requestId`), `ApiContractError` when an answer breaks its schema,
  and `ApiNetworkError` when the API cannot be reached.
- The website never imports `@zappyo/database` or `@zappyo/storage`. ESLint blocks it.
- **Configuration is read per request, never when a module loads.** `next build` (and the Docker image
  build) runs without the environment, and loads every page module to collect its settings. A page whose
  metadata needs the configuration (`robotsFor`) uses `generateMetadata()`, not a top-level `metadata`
  object.
- Fetch in parallel when two requests do not depend on each other.
- Every response is validated. If the API sends something the schema does not expect, that is an error we
  want to see, not hide.

### Cache tags

- Every cached server fetch carries cache tags: a service passes
  `cache: { tags: [cacheTags.settings()], revalidateSeconds: CACHE_LIFETIME_SECONDS.list }` to
  `apiRequest`. Tag names are built by functions in `lib/cache-tags.ts`; nobody writes a tag string by hand.
- Pages render per request over this data cache
  ([FE-0012](./decisions/FE-0012-dynamic-pages-over-a-tagged-data-cache.md)). Never put
  `export const dynamic = 'force-dynamic'` on a page: it switches the data cache off.
- The API tells the website which tags to refresh after an admin publishes, unpublishes or edits something.
- Data that depends on the visitor (favorites, votes, session) is never cached on the server.
- The list of tags is in [routing-and-rendering.md](./routing-and-rendering.md).

## 3. State

Use the simplest place that works, in this order:

1. **The URL.** Page number, sort, search query, filters. If a visitor could want to share or bookmark it,
   it belongs in the URL.
2. **Server data.** Fetched in server components and passed down.
3. **Local component state.** `useState` for things only that component cares about (open/closed, input
   text, player state).
4. **The device.** `localStorage` for favorites, recently played, theme and sidebar choice, behind one small
   typed module per feature. Read it after hydration; reserve space so nothing jumps.
5. **A shared client hook** when several islands need the same device data (for example the favorites count
   in the header and the heart button). Use `useSyncExternalStore` over the storage module.

There is **no global state library** (no Redux, Zustand or similar). Adding one needs a decision record.
See [decisions/FE-0006-url-state-instead-of-a-global-store.md](./decisions/FE-0006-url-state-instead-of-a-global-store.md).

## 4. Forms

- Forms use **React Hook Form** with the **shared Zod schema** from `@zappyo/validation` as the resolver.
  The same schema validates the request in the API.
- Show the error next to the field, in plain words, and move focus to the first field with an error.
- Disable the submit button while sending and show progress. Never allow a double submit.
- Forms that create something (submission, contact message, report) send an `Idempotency-Key`.
- State-changing requests send the `X-CSRF-Token` header. The API client adds it.
- The simple search form is a plain `<form method="get" action="/search">`. It works without JavaScript.

## 5. Styling

- **Tailwind with tokens only.** Use `bg-surf`, `text-mute`, `border-line`, `rounded-lg` and so
  on. No raw colours, no default palette colours, no arbitrary pixel values that are not in
  [ui-ux-design-system.md](./ui-ux-design-system.md).
- No inline `style` attributes, except for values that come from data (a category hue, a tile span, a
  progress width, a game's aspect ratio). Pass those as CSS variables: `style={{ '--hue': category.hue }}`.
- No CSS-in-JS library. No separate CSS files per component. Global CSS holds only tokens and base rules.
- Class lists are composed with one helper (`cn`). Variants of a component are defined with one variant
  helper (`cva`), not with long conditional strings.
- Both themes must look right. Never write `dark:` variants for colour; the tokens already change with the
  theme.
- Responsive rules follow the breakpoints in the design system. Prefer fluid grids over breakpoints.

## 6. Components

- One component per file. File name in kebab-case, component in PascalCase: `game-card.tsx` → `GameCard`.
- Order inside a file: imports → types → the component → small private helpers.
- Props are a named type (`GameCardProps`) with a one-line doc comment per prop that is not obvious.
- A component does one job. If it fetches, decides and draws, split it: a server component that fetches, a
  plain function that decides, a component that draws.
- No business rules inside JSX. Compute values above the `return`, with names.
- Lists have stable `key`s (ids, never the array index).
- Links to our own pages use `next/link` and a helper from `lib/routes.ts`. `@zappyo/ui` navigation pieces
  (`Pagination`, `SortSwitch`, `Breadcrumb`, `Chip`, `TagPill`) do not know Next.js: pass
  `linkComponent={Link}`. To give a link a button's look, use `<Button asChild><Link …/></Button>`.
- External links have `rel="noopener noreferrer"`; links from user or developer content also have
  `rel="nofollow ugc"`.
- Images use `next/image` with `sizes`, width and height.
- Text shown to visitors is never built by gluing strings in many places. Keep wording in the component
  that owns it, ready to be moved to translation files later (multilingual readiness).

## 7. The four states

Every data-driven block has **loading, success, empty and error** states. In the App Router:

| State | How |
|---|---|
| Loading | `<Suspense fallback={<…Skeleton />}>` around a slow block, after the page has decided it exists (`GameGridSkeleton` and `TileGridSkeleton` from `features/catalog` for game grids; no page needs one today, as every read is cached and runs in parallel). Device lists (favorites, recently played) show `GameGridSkeleton` until the device is read. No route-level `loading.tsx` where a page can 404: it would turn the 404 into a `200` ([FE-0013](./decisions/FE-0013-real-404-before-streaming.md)) |
| Success | The component |
| Empty | The component checks for an empty list and renders `EmptyState` |
| Error | `error.tsx` for a route; an error boundary or an inline `ErrorState` with "Try again" for a block |
| Not found | `notFound()` → `not-found.tsx`, with a real 404 status, called before anything streams |

A block that is not essential (ads, "More like this", "Popular right now") must fail quietly: if it breaks,
the rest of the page still works.

## 8. Accessibility

Follow section 10 of [ui-ux-design-system.md](./ui-ux-design-system.md). In code review, check: real links
and buttons, labels on icon buttons, focus ring visible, keyboard works, both themes pass contrast.

## 9. Environment variables

- Read once in `lib/config.ts` and validated with Zod. The website's variables: `WEB_ORIGIN`,
  `API_INTERNAL_URL`, `REVALIDATE_SECRET`, `API_WEBSITE_SECRET` (optional; sent by the server with its API
  requests, backend BE-0025), `WEB_ALLOW_INDEXING`, `WEB_ENABLE_GALLERY`,
  `WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS` (optional, 300 by default: how long the trusted external domains
  are cached for the CSP `frame-src`), and
  `STORAGE_MEDIA_PUBLIC_BASE_URL` (shared with the API; its origin goes into the CSP `img-src`), and
  `GAME_DOMAIN` with `GAME_DOMAIN_PROTOCOL` (shared with the API and the worker; the game hosts go into the
  CSP `frame-src` and the player builds game URLs from them), `STORAGE_UPLOAD_ORIGIN` (optional; else the
  origin of `STORAGE_PUBLIC_ENDPOINT` or `STORAGE_ENDPOINT`, the admin panel's rule: the developer pages'
  `connect-src`, decision 0028) and `BOT_CHECK_SITE_KEY` (optional; Cloudflare's always-pass test key
  `1x00000000000000000000AA` by default, production sets its own; decision 0029) and
  `ANALYTICS_COUNT_AUTOMATED_BROWSERS` (optional, `false` by default: an automated browser sends analytics
  events only when `true`; the Playwright website servers set it, never production; decision 0030
  section 6), and `SENTRY_DSN`, `SENTRY_ENVIRONMENT` and `SENTRY_RELEASE` (optional; read by
  `@zappyo/monitoring`'s `checkMonitoringConfig`, shared with the API and the worker; no DSN sends nothing,
  FE-0032). See `.env.example`. (`next.config.ts` also reads `API_INTERNAL_URL` itself, for the `/api`
  rewrite in development and tests.)
- Code outside `app/` and `features/` imports another feature only through its `index.ts`; ESLint refuses
  `@/features/<name>/…`.
- Only variables that start with `NEXT_PUBLIC_` reach the browser. **Nothing secret may use that prefix.**
  The website uses none today: what the browser needs (the Sentry DSN, the bot-check site key, the game
  domain) is passed down from the server as props.
- Things an admin can change (site name, logo, ad ids, default theme) are **settings from the API**, not
  environment variables.

## 10. A short example

A page fetches; a feature component draws; a small client island handles the one interactive part. Both are
shortened from the real files (`app/(catalog)/category/[slug]/page.tsx`, which also draws the JSON-LD, the
tag pills, the ad slot and the "About" panel, and `features/favorites/components/favorite-button.tsx`,
which also counts favorites for analytics and stops at the favorites limit).

```tsx
// app/(catalog)/category/[slug]/page.tsx — server component (shortened)
import type { JSX } from 'react';

import { categoryBreadcrumb, categoryTitle, LIST_PAGE_SIZE, ListPage, parseListQuery, type SearchParams } from '@/features/catalog';
import { redirectOrNotFound } from '@/features/seo';
import { routes } from '@/lib/routes';
import { getCategory } from '@/services/categories.service';
import { listGames } from '@/services/games.service';

type CategoryPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
};

/** Lists the published games of one category. A hidden or unknown category is a 404 (or its redirect). */
export default async function CategoryPage({ params, searchParams }: CategoryPageProps): Promise<JSX.Element> {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (category === null) {
    return redirectOrNotFound(routes.category(slug));
  }
  const query = parseListQuery(await searchParams);
  const games = await listGames({ category: slug, sort: query.sort, page: query.page, pageSize: LIST_PAGE_SIZE });

  return (
    <ListPage
      breadcrumb={categoryBreadcrumb(category)}
      title={categoryTitle(category.name)}
      hue={category.colorHue}
      sort={{ current: query.sort, hrefForSort: (sort) => routes.category(slug, { sort }) }}
      games={games.data}
      pagination={{
        currentPage: query.page,
        totalPages: games.meta.totalPages,
        hrefForPage: (page) => routes.category(slug, { sort: query.sort, page }),
      }}
      empty={{ title: `No ${category.name.toLowerCase()} games yet`, description: 'New games arrive often.' }}
    />
  );
}
```

```tsx
// features/favorites/components/favorite-button.tsx — client island (shortened)
'use client';

import { Heart } from 'lucide-react';
import type { JSX } from 'react';

import { IconButton, cn } from '@zappyo/ui';

import { useFavorites } from '../hooks/use-favorites';

export type FavoriteButtonProps = {
  /** The game this button saves or removes. */
  slug: string;
};

/** The heart that adds or removes a game from the visitor's favorites, disabled until the device is read. */
export function FavoriteButton({ slug }: FavoriteButtonProps): JSX.Element {
  const { slugs, isFavorite, toggle } = useFavorites();
  const isSaved = isFavorite(slug);

  return (
    <IconButton
      size="action"
      aria-label={isSaved ? 'Remove from favorites' : 'Add to favorites'}
      aria-pressed={isSaved}
      disabled={slugs === null}
      onClick={() => toggle(slug)}
    >
      <Heart aria-hidden="true" className={cn(isSaved && 'fill-current text-acc')} />
    </IconButton>
  );
}
```

What to notice:

- The page has no `'use client'`, no `fetch`, no URL strings and no styling details.
- Names read like sentences: `getCategory`, `redirectOrNotFound`, `isSaved`, `toggle`.
- The only client code is the small button that needs the browser.

## 11. Review checklist for frontend changes

- [ ] Server component unless there is a listed reason.
- [ ] Data through a service; tags from `lib/cache-tags.ts`; URLs from `lib/routes.ts`.
- [ ] Tokens only; both themes checked; a phone width checked.
- [ ] Loading, empty and error states exist.
- [ ] Keyboard and screen reader basics checked.
- [ ] No layout shift (images, ads and late-loading islands reserve their space).
- [ ] Tests from the plan step written and passing.
- [ ] Design system, routing table or other kyp docs updated if something changed.
