# FE-0033 — The JavaScript budget and the Lighthouse gates

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | The team, while building P8-FE-01 and P8-FE-02 |
| **Affects** | `apps/web/package.json` (`sideEffects`), `features/navigation/components/sidebar-drawer-loader.tsx`, `features/game-report/components/report-game-provider.tsx`, `scripts/javascript-budget.ts`, `scripts/src/lighthouse/`, `scripts/lighthouse.ts`, `.github/workflows/ci.yml`; replaces the 110 kB first-load figure in [performance.md](../performance.md) §5 |

## Context

`performance.md` §5 set a first-load JavaScript budget of 110 kB per route, written before the website
was built. P8-FE-01 measured the built website: React, React DOM and the Next.js runtime alone are about
131 KiB gzipped, so no page can reach 110 kB. The first measurement found every page loading 276.7 KiB
of shared JavaScript, because each feature's `index.ts` re-exports pulled every client component of the
feature (the drawer, the report dialog, the consent banner's settings, ...) into every route.

Next.js 16 with Turbopack no longer prints a per-route "First Load JS" table, so the budget needs its own
measurement.

## Decision

1. **The website declares its side effects** (`"sideEffects": ["*.css", "./instrumentation-client.ts",
   "./instrumentation.ts"]` in `apps/web/package.json`). Turbopack then drops re-exports a route does not
   use. This one line cut the shared JavaScript from 276.7 KiB to 243.0 KiB.
2. **Code that only runs after a click loads on demand**: the phone sidebar drawer and the game page's
   report dialog load with `next/dynamic` the first time they open, and stay mounted afterwards (so their
   closing animation and focus return still work). Shared JavaScript is now 228.0 KiB.
3. **The budget**, measured as the gzipped size of every `<script src>` of the page's HTML (polyfills
   marked `nomodule` are left out: modern browsers never download them):
   - **240 KiB** for the JavaScript every page shares (the framework, the shell, consent, analytics);
   - **30 KiB** more for any page, **40 KiB** more for the game page (the player and its ad slots).
   `pnpm js:budget` measures the six pages of `JAVASCRIPT_BUDGET_PAGES` on a running website and fails
   over budget. CI runs it in the Lighthouse job, after the production build is started.
4. **The Lighthouse gates** (median of three runs, phone and desktop, the five pages of
   `LIGHTHOUSE_PAGES`): **errors** for LCP over 2.5 s, layout shift over 0.1 and an accessibility score
   under 0.95; **warnings** for Total Blocking Time over 200 ms and a performance score under 0.9.

## Why

- A budget the framework alone breaks is not a budget; 240 KiB leaves about 12 KiB of room over today's
  shared code, so one new heavy import in the shell fails CI (checked by adding one on purpose).
- Measuring the HTML's scripts needs no undocumented Next.js file and matches what a visitor downloads.
- TBT and the performance score depend on the CPU of the machine running Lighthouse. On the 4-core CI and
  development machines, the same build gave home-page TBT of 172, 254 and 329 ms in three runs. Making them
  errors would fail CI for noise; LCP, layout shift and accessibility were stable and stay errors. The
  numbers are printed in every run's summary, so a real regression is still seen.

## Alternatives considered

- **Keeping 110 kB and moving Zod out of the browser.** Zod is about 34 KiB gzipped and is used by every
  form and every API response check in the browser. Replacing it is a large rewrite for a part of the
  budget; not done now (noted in performance.md as the next large saving).
- **Reading `.next/diagnostics/route-bundle-stats.json`.** Undocumented and changes between versions.
  Rejected for CI; used only for local investigation.
- **Making TBT an error with a looser limit (for example 600 ms).** A limit that loose catches nothing.
  Rejected.

## Consequences

- A change that adds JavaScript to every page must stay within 240 KiB, or change this decision.
- A new click-only feature with heavy code should load on demand like the drawer and report dialog.
- If the CI machines become faster and quieter, TBT and the performance score can become errors.
