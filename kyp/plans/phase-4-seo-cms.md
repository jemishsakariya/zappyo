# Phase 4 — SEO and CMS · Platform overview

| | |
|---|---|
| **Status** | In progress |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Phase 3 done |
| **Last updated** | 2026-12-16 |

## Goal

At the end of Phase 4 every public page has correct, unique metadata and structured data; sitemaps and
`robots.txt` are generated from live data; changed slugs redirect; and admins manage website pages, the
blog, FAQs and all navigation from the admin panel, with drafts, scheduling and revision history.

## Read first

- [../project-understanding.md](../project-understanding.md) — sections 5.8 and 5.10
- [../frontend/seo.md](../frontend/seo.md), [../frontend/routing-and-rendering.md](../frontend/routing-and-rendering.md)
- [../security.md](../security.md) — rich text and XSS rows
- [../adminpanel/screens.md](../adminpanel/screens.md) — content and SEO sections

## Area plans for this phase

| Area | Plan | Builds |
|---|---|---|
| Backend | [backend/plans/phase-4-seo-cms.md](../backend/plans/phase-4-seo-cms.md) | SEO settings and per-page metadata, redirects, sitemap and robots data, pages, blog, FAQs, navigation, revisions, scheduled publishing |
| Frontend | [frontend/plans/phase-4-seo-cms.md](../frontend/plans/phase-4-seo-cms.md) | Metadata, canonical URLs, sitemaps, robots, JSON-LD, redirects, CMS pages, blog, FAQ page, dynamic header, sidebar and footer navigation |
| Admin panel | [adminpanel/plans/phase-4-seo-cms.md](../adminpanel/plans/phase-4-seo-cms.md) | SEO settings, redirects, robots, page editor with revisions and scheduling, blog, FAQs, navigation editors, missing-metadata and broken-link reports |

## In scope / Out of scope

- **In:** all SEO plumbing, all CMS content types, rich text editing and sanitising, starter policy page
  templates, end-to-end scenarios 18 and 20.
- **Out:** the professional legal review of the policy pages (decided on 2026-12-05; done before launch, in Phase 8); multi-language content (the structure stays ready
  for it, but no second language is added); ads on blog pages (Phase 5).

## Order of work

```text
1. Platform: PL-01              (phase review)
2. Backend: SEO metadata and redirects → sitemap data → pages and revisions → blog → FAQs → navigation → scheduling
3. Admin panel: rich text editor → pages → blog → FAQs → navigation → SEO settings and reports
   Frontend: metadata and JSON-LD on existing pages → sitemaps and robots → redirects → CMS pages → blog → navigation
4. Platform: PL-02 → PL-05     (sanitiser test, SEO checks, e2e, phase review)
```

## Steps

- [x] **P4-PL-01 — Review this phase's plans**
  - **Do:** Read all four Phase 4 plans against the code from Phases 1–3 and correct them. Confirm the
    `Proposed` decisions this phase depends on. The rich-text sanitiser was chosen and built in Phase 2;
    this phase reuses it for pages, blog posts and FAQs.
  - **Where:** `kyp/plans/`, area `plans/` folders.
  - **Depends on:** Phase 3.
  - **Done when:** each plan's change log has a "reviewed at phase start" line.
  - **Tests:** none (documentation step).
  - **Built (2026-12-16):** three read-only reviews (backend, website, admin panel) compared the plans with
    the code of Phases 1–3; each finding was checked in the code before it was written down. No decision is
    `Proposed`. The choices the plans left open are settled in
    [decision 0025](../decisions/0025-phase-4-seo-and-content-rules.md): one `is_indexable` per item, SEO
    fields saved through their own route by `seo.manage` or the item's editor, editors that open read-only
    for partial rights, shared public paths and reserved slugs in `@zappyo/validation`, maintenance mode
    keeping the new routes closed, one heading-anchor function, and no analytics identifier before Phase 7.
    Each affected step has a "Plan change (P4-PL-01)" note: 13 backend, 14 website, 12 admin panel and 4
    platform steps, plus a sidebar and routes section in the admin plan.

- [x] **P4-PL-02 — Shared rich-text safety test set**
  - **Do:** Build one set of hostile rich-text inputs (script tags, event-handler attributes, `javascript:`
    links, malformed HTML, style injection, oversized content) and run it against the sanitiser used on
    save and the renderer used on the public site.
  - **Where:** `tests/fixtures/`, backend and frontend test folders.
  - **Depends on:** backend sanitising step, frontend rich-text renderer step.
  - **Done when:** no input in the set can produce executable output on a public or admin page.
  - **Tests:** unit tests on the sanitiser; an end-to-end test that saves hostile content in admin and
    confirms nothing executes on the public page.
  - **Plan change (P4-PL-01, 2026-12-16):** the sanitiser on save (`apps/api/src/common/html/sanitize.ts`) and the website's renderer (`apps/web/lib/sanitize-rich-text.ts`) already share one allow-list (`rich-text-rules.ts` in `@zappyo/validation`, AD-0010) and each has its own hostile tests. The shared set goes in `@zappyo/test-fixtures` (`tests/fixtures/src/`, beside the other content fixtures) as a list of inputs with what must not survive, and both test suites read it, plus the admin viewer's sanitiser. The end-to-end part saves the set through a CMS page and a game's content and checks the public pages.
  - **Progress (2026-12-16, with P4-BE-06):** the set is built: `tests/fixtures/src/hostile-rich-text.ts` (`HOSTILE_RICH_TEXT`, 35 cases with an optional `mustKeep`, and `findUnsafeRichText`, which also reads entity-encoded and tab-split `javascript:`), with its own self-check (`hostile-rich-text.test.ts`, 35 passed). The API sanitiser's unit tests (`sanitize.test.ts`) and the CMS page integration test read it. Still to do: the website renderer's and the admin viewer's tests, and the end-to-end test.
  - **Progress (2026-12-16):** the website renderer and the admin viewer run the set too. `apps/web/lib/sanitize-rich-text.test.ts` puts each case through what `RichText` draws (`sanitizeRichText`, then `layOutRichText`'s anchors, table boxes and lazy images) and `apps/admin/components/rich-text/sanitize-rich-text.test.ts` through the viewer's sanitiser; both check `findUnsafeRichText` and `mustKeep`. **Tests (passed, 2026-12-16):** website 38 tests, admin 58 tests in those files; typecheck and lint clean. The website now has `@zappyo/test-fixtures` as a dev dependency. Still to do: the end-to-end test (with P4-PL-04).
  - **Built (2026-12-16):** the end-to-end part, `tests/e2e/public-site/hostile-rich-text.spec.ts`. Each test watches the website tab for dialogs and page errors. **A CMS page:** the whole set pasted into the page editor in `/pages/new` (one case at a time, so a broken case cannot swallow the next), published in the panel; then the raw set saved through the API (`PATCH /v1/admin/pages/{id}`). **A game:** the set pasted into the Content tab's "How to play" (without the oversized case, over the game field's 50,000-character limit) and saved; then the raw set through `PATCH /v1/admin/games/{id}`. Each time the public page is read until the content is there, and both what the browser draws and what the website sends are checked with `findUnsafeRichText` (nothing) and `mustKeep` (kept); after the paste the end marker must be there too. Nothing ran: no dialog, no page error. In the raw set an unclosed `<noscript>` makes the sanitiser drop the rest of the content, which is safe; the end marker is checked only for the pasted content.
  - **Tests (passed, 2026-12-16):** `hostile-rich-text.spec.ts` (2) on Desktop Chromium: 2 passed, and on Phone Chromium: 2 passed. Lint, typecheck and Prettier clean.

- [x] **P4-PL-03 — Automated SEO checks**
  - **Do:** Add a test that crawls the seeded site and asserts, for each page type: one `<title>`, one meta
    description, a canonical URL, valid Open Graph tags, valid JSON-LD of the expected type, correct
    `robots` meta, and one `<h1>`. Assert that drafts, admin pages, search results and game hosts are not
    indexable. Validate sitemap XML against the schema and check that every sitemap URL returns `200`.
  - **Where:** `tests/e2e/`.
  - **Depends on:** frontend metadata, JSON-LD and sitemap steps.
  - **Done when:** the check runs in CI and fails when a page loses its metadata.
  - **Tests:** this step is the test.
  - **Plan change (P4-PL-01, 2026-12-16):** the website of the end-to-end harness (`tests/e2e/playwright.config.ts`) runs with `WEB_ALLOW_INDEXING` off today, so every page says `noindex`; start it with indexing on (the website's own tests keep it off), so the crawl sees the production rules. The crawl lives in `tests/e2e/public-site/` and reuses the crawl script of P4-FE-12.
  - **Plan change (2026-12-16, while building):** the sitemap files are checked against the rules of the sitemap protocol's XML schema in the test itself (well-formed XML read by the browser's own parser, the root and entries in the sitemap namespace, one absolute `<loc>` of at most 2,048 characters, `lastmod` as a W3C datetime, `changefreq` and `priority` values, at most 50,000 entries, elements of other namespaces allowed), not with an XSD validator, so CI needs no extra tool. Game hosts are checked by the proxy's own test (`X-Robots-Tag: noindex` on every game file, `infrastructure/proxy/test/proxy.integration.test.ts`), not by starting a game host here. Next.js streams a page's metadata into the body for visitors that are not known bots when the page renders on request (the game page), so the title count looks at every `<title>` outside an SVG.
  - **Built (2026-12-16):** `tests/e2e/public-site/seo-checks.spec.ts`, in the e2e "Site-wide Chromium" project (one test at a time, after the browser projects), with the e2e website started with `WEB_ALLOW_INDEXING=true`. It publishes a game in a new category and keeps a second game as a draft, makes every cached copy stale, checks the sitemap files, then crawls with JavaScript off from `/` and every sitemap address (the P4-FE-12 crawl, `apps/web/tests/support/site-crawl.ts`, reached through the new `@web-tests/*` path). Every served page: one `<title>`, one meta description, one `h1`, JSON-LD with the schema.org context. Indexable pages: `index` robots, one canonical that is the page's own address, `og:url` equal to it, `og:title`, `og:description`, `og:type` and an absolute `og:image`, and JSON-LD of the expected types (`Organization` and `WebSite` everywhere; `BreadcrumbList` below home; `VideoGame` on a game; `BlogPosting` on a post). Personal pages and search: `noindex`. The draft answers `404` and is in no sitemap; the admin panel answers `X-Robots-Tag: noindex`; every sitemap address answers `200`; no internal link is broken. The e2e package gains `zod` as a dev dependency.
  - **Tests (passed, 2026-12-16):** `seo-checks.spec.ts` (1 test) passed on the local stack: 64 pages, 57 of them from the sitemaps. Its first run failed on the game pages' title count (the streamed title, above), which also showed the check fails when a page's title is not where it looks. Typecheck and lint clean for the e2e package.

- [x] **P4-PL-04 — End-to-end scenarios for content and SEO**
  - **Do:** Write Playwright scenario 18 (an admin writes, previews, schedules and publishes a blog post; it
    appears on `/blog` and in the sitemap) and scenario 20 (after publish, unpublish, delete and slug
    change, the sitemap and page metadata are correct, and the old slug redirects with a `301`). Add: edit a
    CMS page, restore an older revision; change the footer navigation and see it on the site.
  - **Where:** `tests/e2e/`.
  - **Depends on:** all backend, frontend and admin steps of this phase.
  - **Done when:** the scenarios pass in CI.
  - **Tests:** the scenarios themselves.
  - **Plan change (P4-PL-01, 2026-12-16):** scenarios go in `tests/e2e/scenarios/` (numbered files, as in Phases 2 and 3); the CMS page, revision and footer checks in `tests/e2e/public-site/`. `public-site/cache-refresh.spec.ts` expects an old game slug to answer `404`; it changes to the `301` with P4-BE-03 and P4-FE-06.
  - **Built (2026-12-16, with P4-AD-17):** scenario 18 (`scenarios/18-admin-publishes-a-blog-post.spec.ts`: written, previewed with a real token, scheduled, published; on `/blog`, its category page and the blog sitemap, with its title, canonical and author) and scenario 20 (`scenarios/20-sitemap-and-metadata-update.spec.ts`: a game's sitemap entry, title and canonical after publish, a meta title, a slug change, hide, publish again and the bin; the old slug answers `308`, Next.js's permanent redirect, which search engines read as `301`). `public-site/cms-page-revisions.spec.ts` (a CMS page previewed, published, edited, and revision 1 restored on the website) and `public-site/footer-navigation.spec.ts` (a footer section with a link to a CMS page, seen and followed on the website; in "Site-wide Chromium"). Helpers in `tests/e2e/fixtures/cms-content.ts`. `public-site/cache-refresh.spec.ts` already expected the `308` (changed with P4-FE-06); no change. Details in the admin plan's P4-AD-17.
  - **Tests (passed, 2026-12-16):** Desktop Chromium: the two scenarios, the CMS page spec, `redirects.spec.ts`, `hostile-rich-text.spec.ts` and `cache-refresh.spec.ts`, 8 passed; the footer spec in "Site-wide Chromium" (`--no-deps`), 1 passed; the same six files on Phone Chromium, 8 passed. Not run here: Firefox, WebKit and Phone WebKit; "Done when" (the scenarios pass in CI) is for the CI run.

- [x] **P4-PL-05 — Phase review and kyp update**
  - **Do:** Create the starter policy pages from templates, each with a visible "needs legal review" marker
    in the admin panel. Update the roadmap and "Current state". Review the Phase 5 plans.
  - **Where:** seed data, `kyp/`.
  - **Depends on:** all other Phase 4 steps.
  - **Done when:** `kyp` matches the code; policy templates exist as drafts, not published.
  - **Tests:** none (documentation step).
  - **Plan change (P4-PL-01, 2026-12-16):** the policy drafts are seeded by P4-BE-12 with slugs that match the footer; this step checks them and the "needs legal review" marker in the panel.
  - **Done (2026-12-16):** the eleven policy pages are seeded as drafts (`packages/database/src/seed/policy-pages.ts`, `status: 'DRAFT'`), those with legal weight marked `needsLegalReview`; the panel shows **Needs legal review** in the pages list and the editor (`legal-review-marker.tsx`, checked by `pages-screen.test.tsx` and `page-editor-screen.test.tsx`), and the footer seed's page links (`about-us`, `privacy-policy`, `terms-and-conditions`, `copyright-and-takedown`) match seeded slugs (a link to a draft is left out, P4-FE-11). The Phase 5 plans were read against the code and each affected step got a "Plan change (P4-PL-05 review)" note. The section 13 checklist of `frontend/seo.md` holds for every public route (the SEO checks and the site crawl cover the `h1`, title, description, canonical, robots, sitemap, breadcrumbs and JSON-LD; `/internal/gallery/content` was the one route missing from `routing-and-rendering.md` and now has its row). Roadmap and "Current state" updated. Every area's definition of done is checked below; P4-FE-03 stays open for the owner's check in Google's validators.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Metadata generation, canonical rules, JSON-LD builders, slug and redirect rules, reading time, table of contents, sanitiser (in the area plans) | Vitest |
| Integration | Revisions and restore, scheduled publishing job, redirect creation on slug change, sitemap data | Vitest + real services |
| End-to-end | Scenarios 18 and 20; hostile rich text; navigation changes; the SEO crawl check | Playwright |
| Manual checks | Structured data validated with Google's Rich Results Test on sample pages | — |

## Exit criteria — Phase 4 is done when

- [ ] All steps in this plan and the three area plans are ticked. *(All but P4-FE-03, which waits only for the owner's check in Google's Rich Results test and the Schema.org validator; Blocked items.)*
- [x] Every public page type passes the automated SEO check (`tests/e2e/public-site/seo-checks.spec.ts`, P4-PL-03, and the website crawl `apps/web/tests/site-wide/crawl.spec.ts`; CI run 49783058918 on 1139750, every job green).
- [x] No structured data contains ratings, reviews or facts that are not truly on the page (the rating is only the one shown, `null` below the minimum votes; no reviews; breadcrumbs equal the visible ones: `structured-data.spec.ts`, the JSON-LD unit tests and the crawl's breadcrumb check).
- [x] Changing a slug creates a permanent redirect and updates the sitemap (scenario 20 and `cache-refresh.spec.ts`; the website answers `308`, Next.js's permanent redirect, which search engines treat as `301`).
- [x] Header, sidebar and footer links come from admin-managed navigation, not from code (P4-FE-11, no coded default; `footer-navigation.spec.ts`).
- [x] Hostile rich text cannot execute anywhere (P4-PL-02: the shared hostile set through the API sanitiser, the website renderer, the admin viewer, and saved through a CMS page and a game's content in `hostile-rich-text.spec.ts`).

## Docs to update when this plan is finished

- [../frontend/seo.md](../frontend/seo.md), [../frontend/routing-and-rendering.md](../frontend/routing-and-rendering.md),
  [../backend/api-design.md](../backend/api-design.md), [../backend/database-design.md](../backend/database-design.md),
  [../adminpanel/screens.md](../adminpanel/screens.md), [../security.md](../security.md),
  [../README.md](../README.md), [README.md](./README.md).

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| Publishing the policy pages | Nothing blocks writing them. The owner delegated the policy text to the team: we write these pages from standard practice for a games site with ads. Pages with legal weight are published only after a professional legal review, decided on 2026-12-05 and done before launch (scope in `kyp/security.md` section 6). | 2026-12-04 |
| Search Console verification | The final domain | 2026-12-04 |
| P4-FE-03's manual check in Google's Rich Results test and the Schema.org validator (details in the website plan's Blocked items) | The owner, or a person with a browser: Google answers automated requests with a bot check | 2026-12-16 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-04 | Recorded the owner's answers of 2026-12-04: the team writes the policy pages; a professional legal review is the owner's call. |
| 2026-12-05 | Recorded the owner's answer of 2026-12-05: the team decided a professional legal review of the pages with legal weight is required before launch. |
| 2026-12-16 | **Reviewed at phase start (P4-PL-01).** Phase 4 started at the owner's request with Phase 3 done. No `Proposed` decisions. Decision 0025 settles the open choices; plan changes on every step of the four plans. |
| 2026-12-16 | P4-PL-02 started: the shared hostile rich-text set in `@zappyo/test-fixtures`, read by the API sanitiser tests and the CMS page integration test. |
| 2026-12-16 | P4-PL-02: the website renderer's and the admin viewer's tests read the shared hostile set; the end-to-end part remains. |
| 2026-12-16 | P4-PL-03 done: the e2e SEO checks crawl the site with indexing on and check every page type's title, description, `h1`, canonical, Open Graph, robots and JSON-LD, the sitemap files against the protocol, and that drafts, search, personal pages and the admin panel stay out of search engines. |
| 2026-12-16 | P4-PL-02 done: the hostile set saved through a CMS page and a game's content runs nothing on the public pages. P4-PL-04 done: scenarios 18 and 20, the CMS page with revision restore and the footer link (with P4-AD-17). |
| 2026-12-16 | P4-PL-05 done: policy drafts and the legal-review marker checked, Phase 5 plans reviewed (notes on each affected step), the seo.md checklist checked for every route, exit criteria 2 to 6 met (CI run 49783058918 on 1139750, every job green). Phase 4 waits only for the owner's check of P4-FE-03 in Google's validators. |
