# Phase 5 — Advertising and Monetization · Platform overview

| | |
|---|---|
| **Status** | Blocked (only Google's approval of the live site and the owner's consent tool remain; see Blocked items) |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Phase 4 done. Real ads also depend on Google's approval, which is outside our control |
| **Last updated** | 2026-12-16 |

## Goal

At the end of Phase 5 the advertising system exists end to end: admins manage providers, placements, ad
units and internal campaigns; pages show ads in named slots without layout shift; consent is collected
before personalised ads; games can request interstitial and rewarded ads through the SDK; and ads failing
never stops a game. Everything is proven with internal promotions and provider test modes, so real ads can
be switched on by configuration once Google approves the site.

## Read first

- [../project-understanding.md](../project-understanding.md) — section 5.6
- [../architecture.md](../architecture.md) — section 8
- [../frontend/ads-and-consent.md](../frontend/ads-and-consent.md)
- [../security.md](../security.md) — sections 4.4 and 6
- [../decisions/0011-monitoring-and-ad-reports-come-later.md](../decisions/0011-monitoring-and-ad-reports-come-later.md)

## Area plans for this phase

| Area | Plan | Builds |
|---|---|---|
| Backend | [backend/plans/phase-5-advertising.md](../backend/plans/phase-5-advertising.md) | Providers, placements, ad units, campaigns, public ad configuration, `ads.txt`, consent settings, encrypted credentials |
| Frontend | [frontend/plans/phase-5-advertising.md](../frontend/plans/phase-5-advertising.md) | The ad slot component, provider adapters, consent flow, in-game ads through the SDK |
| Admin panel | [adminpanel/plans/phase-5-advertising.md](../adminpanel/plans/phase-5-advertising.md) | Provider, placement, unit and campaign screens, `ads.txt` editor, consent settings, test mode, emergency off |

## In scope / Out of scope

- **In:** the full ad system with the internal promotion provider working for real; AdSense and H5 Games Ads
  adapters built and exercised in test mode; consent integration; end-to-end scenarios 19 and 23.
- **Out:** ad revenue reports — built only after the providers approve the site
  ([decision 0011](../decisions/0011-monitoring-and-ad-reports-come-later.md)). Google Ad Manager and other
  networks are later adapters; the adapter interface must make them easy to add.

## Order of work

```text
1. Platform: PL-01 → PL-02     (phase review, external accounts started early)
2. Backend: providers → placements and units → campaigns → public ad config → ads.txt → consent settings
3. Admin panel: provider, placement, unit and campaign screens → emergency off
   Frontend: ad slot + internal provider → consent → AdSense adapter → in-game ads through the SDK
4. Platform: PL-03 → PL-05     (policy review, e2e, phase review)
```

## Steps

- [x] **P5-PL-01 — Review this phase's plans**
  - **Do:** Read all four Phase 5 plans against the code from Phases 1–4 and correct them. Confirm the
    `Proposed` decisions this phase depends on. Re-read Google's current AdSense and H5 Games Ads policies
    and integration docs, and correct [../frontend/ads-and-consent.md](../frontend/ads-and-consent.md) where
    they have changed.
  - **Where:** `kyp/plans/`, area `plans/` folders, `kyp/frontend/ads-and-consent.md`.
  - **Depends on:** Phase 4.
  - **Done when:** each plan's change log has a "reviewed at phase start" line.
  - **Tests:** none (documentation step).
  - **Plan change (P4-PL-05 review, 2026-12-16):** the provider keys disagree: `kyp/backend/database-design.md` section 9 lists `adsense`, `h5-games-ads`, `ad-manager`, `direct`, `internal`; the website plan and `kyp/frontend/ads-and-consent.md` use `adsense_display`, `h5_games_ads`, `internal_promo`, `test`; P5-AD-02 shows an Ad Manager card the website plan leaves out of scope. Settle one list in `@zappyo/validation` (for example `AD_PROVIDER_KEYS`) with a decision record and correct the four plans before P5-BE-01.
  - **Built (2026-12-16):** [decision 0027](../decisions/0027-phase-5-advertising-rules.md) settles the open choices: the provider keys
    (`internal_promo`, `adsense_display`, `h5_games_ads`; `test` in code only), the formats, the six system
    placements and the shared page types, one public configuration without device or game query, sizes as
    CSS variables (amends FE-0024), a fixed "Cookie settings" footer control, in-game ads decided by the
    host with H5 Games Ads inside the game frame (Google's iframe guidance), the consent settings, campaign
    targets, and the CI layout-shift gate. Google's current H5 guidance was read through search results
    (this environment cannot open developers.google.com): the tag and every Ad Placement API call go inside
    the game's iframe, `adBreakDone` is always called, and `onReady` sequences loading. The four plans and
    [../frontend/ads-and-consent.md](../frontend/ads-and-consent.md) are corrected to match.

- [ ] **P5-PL-02 — Start the outside approvals**
  - **Do:** With the owner: apply for AdSense and H5 Games Ads with the live or staging site, choose a
    Google-certified consent tool, and collect the publisher id. Record each application's date and status
    in the blocked-items table below. This is started first because approval takes time.
  - **Where:** this plan's blocked-items table; [../README.md](../README.md) open questions.
  - **Depends on:** the owner; a reachable site (staging is enough to prepare, a live domain is needed to apply).
  - **Done when:** each application is submitted or the reason it cannot be is written down.
  - **Tests:** none (outside dependency).
  - **Blocked (2026-12-16):** no application can be sent yet: AdSense and H5 Games Ads review a live site
    on its own domain, which does not exist until deployment (Phase 8), and the accounts, the publisher id
    and the consent tool are the owner's. Rows below and open question 6 in [../README.md](../README.md).

- [x] **P5-PL-03 — Ad policy review**
  - **Do:** Check every placement on every page type against the rules: ads are labelled; no ad sits next to
    game controls or the Play button where a mis-click is likely; no ad overlaps the game; reserved sizes
    prevent layout shift; interstitials appear only at natural breaks with a frequency limit; games marked
    as child-directed do not get personalised ads; nothing asks visitors to click ads.
  - **Where:** a checklist added to [../frontend/ads-and-consent.md](../frontend/ads-and-consent.md).
  - **Depends on:** frontend ad slot steps.
  - **Done when:** the checklist is filled in for homepage, listing, game and blog pages on desktop and mobile.
  - **Tests:** an end-to-end test measures the distance between the Play button and the nearest ad slot,
    and asserts layout shift stays at or under 0.1 when ads load late or not at all.
  - **Plan change (P4-PL-05 review, 2026-12-16):** the Lighthouse layout-shift gate measures the empty slots that `WEB_SHOW_AD_PLACEHOLDERS=true` draws in CI (`.github/workflows/ci.yml`, decision 0024). Once Phase 5 replaces the placeholders, say whether CI seeds enabled placements filled by the test or internal provider, or keeps the flag as a fallback.
  - **Decided (P5-PL-01):** the demo seed turns test mode on and enables the six system placements; the flag goes ([decision 0027](../decisions/0027-phase-5-advertising-rules.md) point 12).
  - **Built so far (2026-12-16):** the demo seed part. `ensureTestAds` in `scripts/src/demo/seed-demo.ts` stores `{"testMode": true}` in the `ads` settings and enables the six system placements, only while no `ads` settings were ever saved, and the seed refreshes the `ads` and `settings` caches. **Tests (passed, 2026-12-16):** `scripts/src/demo/seed-demo-ads.integration.test.ts`, 3 tests in a rolled-back transaction (fresh database; settings already saved; second run). The checklist, the distance and layout-shift tests, and removing the flag (with the website wiring) are still to do.
  - **Built so far (website, 2026-12-16):** the flag is removed everywhere (config, code, tests, the CI Lighthouse job). `apps/web/tests/site-wide/ads.spec.ts` measures the distance from the Play button, the action bar and the pagination to the nearest slot (at least 24px) and layout shift under 0.1 with slots filled, unfilled and blocked (passed locally). The checklist and the Lighthouse gate on the demo seed in CI are still to do.
  - **Built (2026-12-16):** the checklist is section 12 of [../frontend/ads-and-consent.md](../frontend/ads-and-consent.md), filled in for home, listing, game and blog on a computer and a phone, each line with the test that checks it. The minimum is 24px from the ad's box to Play, Restart, Play fullscreen and the page links: the spacing WCAG 2.2 asks between targets, and room for a missed tap, which Google's policies treat as an accidental click (section 3). Measuring layout shift when ads never come found a real shift: a slot given up at the 10 s time limit while on the screen pushed the content under it up (0.1005 on a blog post at 390 × 844, 0.127 on a game page in a tall phone window). Fixed by [FE-0029](../frontend/decisions/FE-0029-a-failed-ad-slot-keeps-its-room-while-seen.md): a failed slot keeps its room, unlabelled, while it is seen, and closes once off the screen.
  - **Tests (2026-12-16, run, passed):** `apps/web/tests/site-wide/ads.spec.ts` ("Site-wide Chromium", 15 tests): "no ad sits within 24px of Play, the action bar or the page links, on a computer or a phone" (1440 × 900 and 390 × 844; also no slot inside the player stage); "pages do not move when ads come late or never, on a computer or a phone" (layout shift ≤ 0.1 on home, `/games`, a game page, `/blog` and a post with every ad 2.5 s late, at 1440 and 390 wide; and on a game page and a post when the provider never answers, also at 390 × 844); "a slot the provider cannot fill keeps its room while seen" (layout shift 0). `features/ads/components/ad-slot.test.tsx` (the emptied slot, closing off the screen, no observer). The CI Lighthouse job measures the demo seed's test-mode slots; its result is read from CI.

- [x] **P5-PL-04 — End-to-end scenarios for advertising**
  - **Do:** Write Playwright scenario 19 (an admin creates a placement, assigns an internal campaign,
    targets it by device and page, sees it on the site, disables ads for one game, then uses the emergency
    switch and sees every ad disappear) and scenario 23 (with the ad provider blocked, timing out or
    returning nothing, the page renders and the game starts and plays normally). Add: no ad script loads
    before consent where consent is required; a game using the SDK requests an interstitial and resumes
    whether or not an ad was shown.
  - **Where:** `tests/e2e/`.
  - **Depends on:** all backend, frontend and admin steps of this phase.
  - **Done when:** the scenarios pass in CI using the internal provider and a simulated blocked provider.
  - **Tests:** the scenarios themselves.
  - **Plan change (P4-PL-05 review, 2026-12-16):** scenarios 19 and 23 are also listed in P5-AD-11: this step owns them. The emergency switch and placement changes affect every page, so put them in `tests/e2e/scenarios/` and add them to `SITE_WIDE_TESTS` in `tests/e2e/playwright.config.ts`, and give the e2e website a short lifetime for the proxy's provider source, as `WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS: '1'` does for trusted domains.
  - **Built (2026-12-16):** `tests/e2e/scenarios/19-admin-runs-an-ad-campaign.spec.ts` and `23-a-broken-ad-provider-never-breaks-the-site.spec.ts`, both in `SITE_WIDE_TESTS`, with `tests/e2e/fixtures/ads.ts` (snapshot and restore of the ad settings, placements, providers and test campaigns after every test, a 728 × 90 banner upload, the Google guard). Scenario 19 drives the panel's screens: Internal promotions turned on (Ad providers), "Below the player" set to game pages on tablets and computers and filled by our promotions (Placements; a system placement: a custom one would show only on the homepage), the banner uploaded (Media) and a campaign run on it (Campaigns); on the website the banner shows under the player, labelled, linking to `/games`, with no CSP refusal, hidden on a phone and absent from `/` and `/games`; the game's Advertising tab removes it from that game only; the emergency switch (typed `ADS OFF` and a reason) removes every ad. Scenario 23 publishes a real build of the Canvas SDK example (SDK ad capabilities on) and plays it with AdSense on both game-page slots and Google's script blocked, never answering or empty (the page renders, the slots are given up, the game plays a whole round and the next); with the STUB banner required, no ad script before an answer while the game plays; and in test mode an interstitial at the game's own break (round over, play again): shown, then held back by the frequency limit, then refused with every ad off, the game playing again each time. The SDK example already asks at its natural break, so it needed no change; asking on demand runs through the SDK inside its frame in `ads.spec.ts` (P5-FE-08). Found on the way: `internal_promo` refused the media host's plain `http://` images, so a campaign could never show in development or these tests; it now accepts the site's own media origin (`mediaOrigins`, P5-FE-02). The e2e website starts with an empty data cache; no short ads lifetime was needed (the worker refreshes the `ads` tag).
  - **Tests (2026-12-16, run, passed locally):** `pnpm exec playwright test scenarios/19-… scenarios/23-… --project="Site-wide Chromium" --no-deps`: 4 passed, no request reached Google, and the ad settings were back as before afterwards. To tick once they pass in CI.
  - **Tests (passed in CI, 2026-12-16):** run 49834913051 (commit 81cdc94), job "Browser tests (scenarios, all browsers)": scenario 19 and the three tests of scenario 23 passed in "Site-wide Chromium" (281 passed, 15 skipped, none failed).

- [x] **P5-PL-05 — Phase review and kyp update**
  - **Do:** Update the roadmap and "Current state". List clearly what is implemented, what is tested, and
    what is blocked on provider approval. Review the Phase 6 plans.
  - **Where:** `kyp/`.
  - **Depends on:** all other Phase 5 steps.
  - **Done when:** `kyp` matches the code and the blocked list is accurate.
  - **Tests:** none (documentation step).
  - **Done (2026-12-16):** the roadmap ([README.md](./README.md)) and "Current state" ([../README.md](../README.md)) list what is built, tested and blocked. Every step of the four Phase 5 plans is ticked or marked `Blocked` with what it waits for: P5-PL-02, P5-BE-11, P5-FE-06, 07, 09, 13 and 14 (only their live or consent-tool parts), P5-AD-09 and P5-AD-10. The docs this plan lists were checked against the code (ads-and-consent.md, both api-design.md files, database-design.md, screens.md, security.md). The Phase 6 plans were reviewed against the code: each of the four has a "Review notes from P5-PL-05" section for P6-PL-01 to settle (the upload and build pipeline assume an admin and a game; the upload cleanup would delete a submission's files; statuses, tables, settings groups, CSP for uploads and the bot check, test locations).
  - **Tests (passed in CI):** run 49839448574 (commit 4692708): every job but the website's screenshot test of the homepage, whose baselines still drew the old dashed ad placeholder; they are accepted from CI's own screenshots one by one (a failing screenshot test stops at its first image).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Placement targeting rules, campaign date windows, frequency limits, provider config validation, consent state logic (in the area plans) | Vitest |
| Integration | Public ad configuration never exposes secrets; credential encryption; `ads.txt` output | Vitest + real services |
| End-to-end | Scenarios 19 and 23; consent gating; SDK ad request and resume | Playwright |
| Manual checks | AdSense and H5 Games Ads in Google's test mode on staging, once accounts exist | — |

## Exit criteria — Phase 5 is done when

- [x] All steps that are not blocked are ticked in this plan and the three area plans.
- [x] Internal promotions work fully: created in admin, shown in slots, scheduled by date, targeted by device and page.
- [x] A blocked, slow or empty ad provider never delays or breaks a page or a game.
- [x] No ad script or personalised request happens before consent where consent is required.
- [x] The emergency switch removes every ad at once.
- [x] Admin ad settings accept only validated ids — never free-form scripts.
- [x] Every step waiting on Google approval is marked `Blocked` with its date; nothing blocked is reported as done.

## Docs to update when this plan is finished

- [../frontend/ads-and-consent.md](../frontend/ads-and-consent.md), [../backend/api-design.md](../backend/api-design.md),
  [../backend/database-design.md](../backend/database-design.md), [../adminpanel/screens.md](../adminpanel/screens.md),
  [../security.md](../security.md), [../README.md](../README.md), [README.md](./README.md).

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| Real AdSense display ads | Google AdSense approval of the live site | 2026-12-04 |
| Real in-game interstitial and rewarded ads | Google H5 Games Ads approval | 2026-12-04 |
| Consent tool integration with real settings | Owner's choice of a Google-certified consent tool | 2026-12-04 |
| Ad revenue reports (Phase 7 screens) | Provider approval and reporting API access | 2026-12-04 |
| P5-PL-02 (sending the applications) | A live site on its own domain, and the owner's Google accounts | 2026-12-16 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-16 | Notes from the Phase 4 review (P4-PL-05) on P5-PL-01, 03 and 04: one provider key list, the CI layout-shift gate's placeholders, and where scenarios 19 and 23 run. |
| 2026-12-16 | Reviewed at phase start (P5-PL-01): decision 0027 written; the four plans and ads-and-consent.md corrected; P5-PL-01 ticked. |
| 2026-12-16 | P5-PL-03 part: the demo seed turns the ads' test mode on and enables the six system placements on a fresh database (decision 0027 point 12), with an integration test. |
| 2026-12-16 | P5-PL-03 done: the policy checklist (ads-and-consent.md section 12), the 24px and layout-shift tests on a computer and a phone, and FE-0029 for the shift a failed slot made. P5-PL-04 built: scenarios 19 and 23 in "Site-wide Chromium", passed locally. |
| 2026-12-16 | CI keeps the Unity sample for the integration job too (the worker's build tests), and the last pages without ad placeholders are accepted from CI's screenshots. Scenario 19 gained its second test (P5-AD-05, 06, 08 and 11). |
| 2026-12-16 | P5-PL-04 done: scenarios 19 and 23 passed in CI (run 49834913051). The Phase 6 plans reviewed for P5-PL-05 (notes in each). |
| 2026-12-16 | P5-PL-05 done: the phase review. Every step is ticked or Blocked; status Blocked on Google's approval and the owner's consent tool. |
| 2026-12-16 | CI run 49853776281 (commit 0321d63) is green on every job, with every Phase 5 test in it. |
