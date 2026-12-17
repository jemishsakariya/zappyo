# 0024 — Lighthouse CI runs as a report on a seeded demo catalogue

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | Team (P3-PL-03) |
| **Affects** | `scripts/lighthouse.ts`, `scripts/src/lighthouse/`, `scripts/seed-demo.ts`, `scripts/src/demo/`, the `lighthouse` job of `.github/workflows/ci.yml`, `pnpm-workspace.yaml` (`@lhci/cli`); [frontend/performance.md](../frontend/performance.md) sections 9 and 11, [backend/database-design.md](../backend/database-design.md) section 15, [testing.md](../testing.md), [tech-stack.md](../tech-stack.md) |

> **Changed by [FE-0033](../frontend/decisions/FE-0033-javascript-budget-and-lighthouse-gates.md)
> (P8-FE-02, 2026-12-17):** LCP over 2.5 s and an accessibility score under 0.95 fail the job too, the
> pages include search and a blog post (the demo seed adds one post), and `pnpm js:budget` runs first.

## Context

P3-PL-03 asks for Lighthouse on the homepage, a category page and a game page (before Play), on a phone and a
desktop profile, shown on every pull request, as a report until Phase 8 makes it a gate. An empty site
measures nothing, so the step also builds the development-only demo catalogue of database-design.md
section 15, with pictures we are allowed to use.

## Decision

1. **Lighthouse CI (`@lhci/cli`, Apache-2.0) runs from `pnpm lighthouse`** (`scripts/lighthouse.ts`). For each
   profile (`mobile`, the default throttled phone, and `desktop`, Lighthouse's desktop preset) it runs
   `lhci collect` three times per page, `lhci assert`, and `lhci upload --target=filesystem`. Reports stay on
   the runner and in the job's `lighthouse-report` artifact (14 days); nothing goes to the public temporary
   storage or to an LHCI server.
2. **A report, with one gate.** Layout shift (CLS ≤ 0.1, median of three runs, with the empty ad slots drawn
   by `WEB_SHOW_AD_PLACEHOLDERS=true`) fails the job: it is the plan's one test and it does not depend on the
   runner's speed. LCP ≤ 2.5 s, total blocking time ≤ 200 ms, performance ≥ 0.9 and accessibility ≥ 0.95
   only warn. Phase 8 turns them into errors.
3. **Every run shows its numbers.** The script writes one Markdown table (page, profile, the four scores,
   LCP, CLS, TBT) to `lighthouse-report/summary.md`, to the console and to the GitHub job summary, so the
   scores are on the pull request's checks page.
4. **Chrome runs with `--headless=new --no-sandbox`.** The CI runner and the development container run
   Chrome as root, where the sandbox cannot start; the measured pages are our own production build on
   localhost. No other Chrome security check is turned off.
5. **The demo catalogue (`pnpm db:seed:demo`)** adds 8 categories and 40 games with invented names, play
   counts and publish dates (two a day for the first week, so "new" and "trending" have content). Each game
   is the example Canvas game of `@zappyo/game-sdk`, copied to the game host as a READY build. Its icon
   and thumbnail are drawn by the script (gradients and shapes, no text, no copied art) and go through the
   worker's real `process-image` job, so the site serves the same WebP and AVIF variants as for real
   uploads; the worker must therefore run first. The seed is safe to run again, refuses
   `NODE_ENV=production`, and bumps the API cache versions and asks the website to refresh, like an admin
   change.

## When to revisit

- In Phase 8, when the warnings become errors and JavaScript-size budgets and a blog page are added.
- If the runner's timings vary so much that the report is noise: then measure more runs or move to a
  dedicated machine.
- If the demo seed must run in a shared environment: it is for local and CI databases only.
