# FE-0007 — Lists are paginated with real page URLs; infinite scroll is only an enhancement

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner |
| **Affects** | `apps/web/features/catalog`, `apps/web/features/blog`, [seo.md](../seo.md), [routing-and-rendering.md](../routing-and-rendering.md) |

## Context

The spec says: "Use SEO-compatible pagination even if infinite scrolling is offered." The catalogue will
grow to hundreds and then thousands of games. Search engines follow links; they do not scroll. The
prototype shows numbered pagination ("1 2 3 Next →") on category pages.

## Decision

Every list of games or posts is split into pages that each have their own URL (`?page=2`) and are linked
with real `<a>` elements. Any "Load more" or infinite scroll added later must sit on top of these pages and
must not replace them.

Rules that follow:

1. Page 1 is the plain URL. `?page=1` is never linked.
2. Each page is its own canonical URL and has a unique title ("… — Page 2").
3. The sort order is a query parameter too, but sort variants point their canonical at the default order.
4. A page number beyond the last page returns a real `404`.
5. Pagination data comes from the API's `meta` (`page`, `pageSize`, `total`, `totalPages`).
6. The pagination component follows the prototype's look and is used on every list.
7. Every published game must be reachable by following plain links from the home page.

## Why

- It is an explicit requirement.
- Every game gets a crawlable path, which is the base of organic discovery.
- Each page can be statically cached.
- It works without JavaScript and is easy to test.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Real page URLs (chosen) | Crawlable; cacheable; simple; matches the prototype | Visitors click to see more |
| Infinite scroll only | Feels smooth | Deep games are unreachable for crawlers; back button and footer become hard to use; heavy pages |
| "Load more" button only, no URLs | Simple UI | Same crawl problem |

## Consequences

- A change of page is a navigation. With static pages and prefetching it is fast.
- If infinite scroll is added, it must update the URL as pages load and keep the plain links in the HTML.
- The footer always stays reachable.

## When to revisit

If analytics show that visitors rarely go past page 1 and a tested "Load more" enhancement would clearly
help. The page URLs stay in any case.
