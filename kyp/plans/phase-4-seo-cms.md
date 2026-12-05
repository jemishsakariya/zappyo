# Phase 4 — SEO and CMS · Platform overview

| | |
|---|---|
| **Status** | Not started |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Phase 3 done |
| **Last updated** | 2026-12-05 |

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

- [ ] **P4-PL-01 — Review this phase's plans**
  - **Do:** Read all four Phase 4 plans against the code from Phases 1–3 and correct them. Confirm the
    `Proposed` decisions this phase depends on. The rich-text sanitiser was chosen and built in Phase 2;
    this phase reuses it for pages, blog posts and FAQs.
  - **Where:** `kyp/plans/`, area `plans/` folders.
  - **Depends on:** Phase 3.
  - **Done when:** each plan's change log has a "reviewed at phase start" line.
  - **Tests:** none (documentation step).

- [ ] **P4-PL-02 — Shared rich-text safety test set**
  - **Do:** Build one set of hostile rich-text inputs (script tags, event-handler attributes, `javascript:`
    links, malformed HTML, style injection, oversized content) and run it against the sanitiser used on
    save and the renderer used on the public site.
  - **Where:** `tests/fixtures/`, backend and frontend test folders.
  - **Depends on:** backend sanitising step, frontend rich-text renderer step.
  - **Done when:** no input in the set can produce executable output on a public or admin page.
  - **Tests:** unit tests on the sanitiser; an end-to-end test that saves hostile content in admin and
    confirms nothing executes on the public page.

- [ ] **P4-PL-03 — Automated SEO checks**
  - **Do:** Add a test that crawls the seeded site and asserts, for each page type: one `<title>`, one meta
    description, a canonical URL, valid Open Graph tags, valid JSON-LD of the expected type, correct
    `robots` meta, and one `<h1>`. Assert that drafts, admin pages, search results and game hosts are not
    indexable. Validate sitemap XML against the schema and check that every sitemap URL returns `200`.
  - **Where:** `tests/e2e/`.
  - **Depends on:** frontend metadata, JSON-LD and sitemap steps.
  - **Done when:** the check runs in CI and fails when a page loses its metadata.
  - **Tests:** this step is the test.

- [ ] **P4-PL-04 — End-to-end scenarios for content and SEO**
  - **Do:** Write Playwright scenario 18 (an admin writes, previews, schedules and publishes a blog post; it
    appears on `/blog` and in the sitemap) and scenario 20 (after publish, unpublish, delete and slug
    change, the sitemap and page metadata are correct, and the old slug redirects with a `301`). Add: edit a
    CMS page, restore an older revision; change the footer navigation and see it on the site.
  - **Where:** `tests/e2e/`.
  - **Depends on:** all backend, frontend and admin steps of this phase.
  - **Done when:** the scenarios pass in CI.
  - **Tests:** the scenarios themselves.

- [ ] **P4-PL-05 — Phase review and kyp update**
  - **Do:** Create the starter policy pages from templates, each with a visible "needs legal review" marker
    in the admin panel. Update the roadmap and "Current state". Review the Phase 5 plans.
  - **Where:** seed data, `kyp/`.
  - **Depends on:** all other Phase 4 steps.
  - **Done when:** `kyp` matches the code; policy templates exist as drafts, not published.
  - **Tests:** none (documentation step).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Metadata generation, canonical rules, JSON-LD builders, slug and redirect rules, reading time, table of contents, sanitiser (in the area plans) | Vitest |
| Integration | Revisions and restore, scheduled publishing job, redirect creation on slug change, sitemap data | Vitest + real services |
| End-to-end | Scenarios 18 and 20; hostile rich text; navigation changes; the SEO crawl check | Playwright |
| Manual checks | Structured data validated with Google's Rich Results Test on sample pages | — |

## Exit criteria — Phase 4 is done when

- [ ] All steps in this plan and the three area plans are ticked.
- [ ] Every public page type passes the automated SEO check.
- [ ] No structured data contains ratings, reviews or facts that are not truly on the page.
- [ ] Changing a slug creates a `301` redirect and updates the sitemap.
- [ ] Header, sidebar and footer links come from admin-managed navigation, not from code.
- [ ] Hostile rich text cannot execute anywhere.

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

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-04 | Recorded the owner's answers of 2026-12-04: the team writes the policy pages; a professional legal review is the owner's call. |
| 2026-12-05 | Recorded the owner's answer of 2026-12-05: the team decided a professional legal review of the pages with legal weight is required before launch. |
