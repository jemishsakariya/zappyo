# Phase 5 — Advertising and Monetization · Admin panel

| | |
|---|---|
| **Status** | Blocked (P5-AD-09 and P5-AD-10 wait for the owner's consent tool and for the providers; every other step is done) |
| **Area** | Admin panel |
| **Depends on** | Admin Phase 4 done. Backend Phase 5 (ad providers, placements, units, campaigns, ads.txt, consent settings, ad rules). Frontend Phase 5 (placement slots on the public site). |
| **Last updated** | 2026-12-16 |

## Goal

An Advertising Manager controls ads without code: which providers are on, their identifiers, named
placements and the units that fill them, direct sponsorships and internal promos, `ads.txt`, consent
settings, test mode, per-game ad switches, and one emergency switch that turns every ad off. Revenue reports
are prepared but stay blocked until the providers approve the site.

## Read first

- [../screens.md](../screens.md) — Advertising section
- [../security.md](../security.md) — sections 4, 9 and 10 (no ad code in the admin panel, typed fields only, write-only secrets)
- [../conventions.md](../conventions.md), [../ui-ux.md](../ui-ux.md)
- [../../backend/api-design.md](../../backend/api-design.md)
- [../../decisions/0011-monitoring-and-ad-reports-come-later.md](../../decisions/0011-monitoring-and-ad-reports-come-later.md)
- [../../plans/phase-5-advertising.md](../../plans/phase-5-advertising.md) — the phase overview

## In scope / Out of scope

- **In:** ads overview with emergency switch and status chips, providers, placements, ad units, campaigns and
  promos, per-game Advertising tab, global ad rules, `ads.txt`, consent settings, test mode, reports screen
  (built against the report schema, blocked for real provider data).
- **Out:** pasting ad snippets or custom scripts — never. Previewing live ads inside the admin panel — never;
  admins check placements on the public site. Revenue sharing with developers — not planned.

## Steps

### Overview and safety

- [x] **P5-AD-01 — Ads overview and emergency switch**
  - **Do:** Build `/ads`: cards for each provider's state, test mode, consent status and counts of enabled
    placements. Add the **Turn all ads off** switch: typed confirmation and a required reason; turning ads
    back on also confirms. Add the top-bar chips **Ads off** and **Test mode**, visible on every screen while active.
  - **Where:** `features/ads/`, `app/(panel)/ads/page.tsx`, `components/layout/top-bar.tsx`
  - **Depends on:** Phase 1 building blocks; backend ad settings endpoints.
  - **Done when:** using the switch removes ads from the public site within seconds and gameplay is unaffected.
  - **Tests:** component — typed confirmation and reason required; switch hidden without `ads.manage`; chips
    appear while active. End-to-end — covered in P5-AD-11.
  - **Plan change (P4-PL-05 review, 2026-12-16):** there is no `components/layout/top-bar.tsx`: the top bar is in `components/layout/panel-shell.tsx`, filled through its `topBarEnd` slot. Decide which permission may read the status for the chips, since not every role has `ads.view`.
  - **Built so far (2026-12-16):** `/ads` (`AdsOverviewScreen`): fact cards (ads on the website with the off reason, test mode, consent tool, placements on of total and running campaigns), the three providers with their switch, check result and "Needs approval" note, and the `EmergencySwitch` (`ads.manage` only): **Turn all ads off** asks for the typed word `ADS OFF` and a reason of 3 to 500 characters (`AdsSwitchBodySchema`); **Turn ads back on** asks for a reason only. The chips are `AdsStatusChips` in the `topBarEnd` slot of `app/(panel)/layout.tsx`: they read `GET /v1/admin/ads/status`, which every signed-in admin may read, show only while ads are off or test mode is on, link to `/ads` and `/ads/settings` for an admin who may open them, and are read again on window focus and after every ad change, never on a timer (polling would keep the session alive past its idle sign-out). Component tests pass (`features/ads/components/ads-overview-screen.test.tsx`: typed word and reason required, switch hidden without `ads.manage`, chips while active). Open: the end-to-end check that the switch empties the public site (P5-AD-11, needs the frontend Phase 5).
  - **End to end (scenario 19, `tests/e2e/scenarios/19-admin-runs-an-ad-campaign.spec.ts`, P5-PL-04; passed locally 2026-12-16):** the emergency switch on `/ads`, with the typed `ADS OFF` and a reason, removes every ad from the website.

  - **Tests (passed in CI, 2026-12-16):** run 49839448574 (commit 4692708), job "Browser tests (scenarios, all browsers)": both tests of scenario 19 passed; the admin panel jobs (role matrix, `advertising.spec.ts`, the unit tests) passed in the same run.
### Providers, placements, units

- [x] **P5-AD-02 — Providers**
  - **Do:** Build `/ads/providers` (cards: AdSense display, H5 Games Ads, Ad Manager, direct sponsor,
    internal promos; enabled state; connection status; "Needs approval" note where it applies) and the
    provider form. Each provider's fields come from its schema: publisher id and similar identifiers
    validated by pattern, test mode, secret credentials as write-only `SecretField`.
  - **Where:** `features/ads/` (providers), `app/(panel)/ads/providers/`
  - **Depends on:** backend provider endpoints and per-provider config schemas.
  - **Done when:** a provider can be configured, enabled and disabled; a secret is never shown after saving.
  - **Tests:** component — malformed publisher id rejected; secret field shows "Saved" and Replace only;
    enabling a provider with missing required fields is refused with the list.
  - **Plan change (P4-PL-05 review, 2026-12-16):** `SecretField` exists (`components/form/text-fields.tsx`): reuse it. Leave the Ad Manager card out until its adapter exists (P5-PL-01's key list).
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md)):** three cards: AdSense display, H5 Games Ads, and Internal promotions (house promotions and direct sponsors).
  - **Built so far (2026-12-16):** `/ads/providers` (`AdProvidersScreen`): one card per provider with its formats, a switch for `ads.manage` (turning on with an empty required field is refused in place with the list, `missingProviderFields`, before any request), "Needs approval", the last check and **Check configuration** (`POST …/test-connection`). `/ads/providers/[providerId]` (`AdProviderSettingsScreen`, `ads.manage`): the switch, each provider's typed fields checked with its own schema (`AD_PROVIDER_PUBLIC_CONFIG`; a bad publisher id is refused), and `SavedSecretField` for `reportingRefreshToken`: "Saved" and **Replace** only; an empty box keeps the saved value. The save is a plain function, not a mutation hook, so a secret never sits in the query cache. `422 AD_PROVIDER_INCOMPLETE` lands on the switch.
  - **Tests (passed, 2026-12-16):** `features/ads/components/providers-screen.test.tsx` and `features/ads/lib/ad-forms.test.ts`: malformed publisher id rejected; a saved secret shows "Saved" and Replace only and is sent only when replaced; switching on with missing fields is refused with the list.

- [x] **P5-AD-03 — Placements**
  - **Do:** Build `/ads/placements`: table (name, page type, position, device, reserved size, enabled, filled
    by) and an edit dialog. Placement names come from the registry the public site knows; an admin can
    enable, disable, target devices and pages, and choose what fills each one. Show a small page diagram
    marking where the placement sits.
  - **Where:** `features/ads/` (placements), `app/(panel)/ads/placements/`
  - **Depends on:** P5-AD-02; backend placement endpoints; frontend placement registry.
  - **Done when:** disabling a placement removes its slot from the public page without layout shift elsewhere.
  - **Tests:** component — four states; a placement cannot be filled by a disabled provider; device targeting saves.
  - **Built so far (2026-12-16):** `/ads/placements` (`AdPlacementsScreen`, the API sends the whole list; the table pages it in the browser): name and key, shown, pages, devices, reserved size and what fills it; row actions Edit, Turn on or off and Delete (only for an admin's own placements: the six system placements cannot be deleted). `PlacementDialog` with a small page drawing (`PlacementDiagram`): pages limited to the placement's `allowedPageTypes` (a new placement is for the homepage only), devices, the reserved size on each, what fills it (a provider that is off is shown "(off)" and cannot be chosen, unless it already fills the placement) and whether it shows. A key in use (`409 ALREADY_EXISTS`) lands on the key. Component tests pass (`placements-screen.test.tsx`: loading, empty, error and data states; an off provider not choosable; devices and sizes saved). Open: the public page check (frontend Phase 5).
  - **End to end (scenario 19, `tests/e2e/scenarios/19-admin-runs-an-ad-campaign.spec.ts`, P5-PL-04; passed locally 2026-12-16):** "Below the player" edited in its dialog (game pages, tablets and computers only, filled by Internal promotions, shown) reaches the website: on a game page on a computer, hidden on a phone, absent from other pages.

  - **Tests (passed in CI, 2026-12-16):** run 49839448574 (commit 4692708), job "Browser tests (scenarios, all browsers)": both tests of scenario 19 passed; the admin panel jobs (role matrix, `advertising.spec.ts`, the unit tests) passed in the same run.
- [x] **P5-AD-04 — Ad units**
  - **Do:** Build `/ads/units`: table (provider, unit id, format, linked placements) and dialog. The format
    limits which placements the unit can fill (an ordinary display unit can never be chosen for an
    interstitial or rewarded slot).
  - **Where:** `features/ads/` (units), `app/(panel)/ads/units/`
  - **Depends on:** P5-AD-02
  - **Done when:** a unit can be created and linked to a compatible placement.
  - **Tests:** component — unit id pattern per provider; incompatible format and placement pairs are not offered.
  - **Built so far (2026-12-16):** `/ads/units` (`AdUnitsScreen`) and `UnitDialog`: provider (AdSense display, H5 Games Ads; our own promotions use campaigns), only the formats that provider serves, the unit id with the provider's rule (AdSense: 10 digits, required; H5 Games Ads: none needed, 10 digits if given), and the placement for a display unit only, offered only when no other unit fills it and it is empty or filled by the same provider. `409 PLACEMENT_HAS_UNIT` lands on the placement field.
  - **Tests (passed, 2026-12-16):** `features/ads/components/units-screen.test.tsx` and `features/ads/lib/ad-forms.test.ts`: unit id pattern per provider; incompatible format and placement pairs not offered.

- [x] **P5-AD-05 — Campaigns and internal promos**
  - **Do:** Build `/ads/campaigns`: table (name, type: sponsorship or internal promo, placements, start, end,
    status) and form: name, image from the media library with required sizes, target link (https or an
    internal page), placements, start and end dates, enabled. Status is calculated: scheduled, running, ended.
  - **Where:** `features/ads/` (campaigns), `app/(panel)/ads/campaigns/`
  - **Depends on:** P5-AD-03, Phase 2 media picker.
  - **Done when:** a running campaign shows in its placement on the public site and stops at its end date.
  - **Tests:** component — end must be after start; overlapping campaigns on one placement show a warning
    with the rule that decides which one shows.
  - **Built so far (2026-12-16):** `/ads/campaigns` (`AdCampaignsScreen`): the paginated list (`ListAdCampaignsQuerySchema`: status filter, sort by start, name or priority, newest start first) with each status worked out now from its dates and switch (`campaignStatusAt`). `CampaignDialog`: kind, name, image by media id (`MediaFormField`), image description, target (`https://` or a path on the site), start and end in the admin's time zone, placements, priority and on/off; the end must be after the start. Warnings while typing: another running or scheduled campaign in the same placement at the same time, naming the rule (the higher priority shows; equal priorities are flagged), and a chosen placement our own promotions do not fill. Component tests pass (`campaigns-screen.test.tsx`, `ad-forms.test.ts`). Open: the public page check (frontend Phase 5).
  - **End to end (scenario 19, `tests/e2e/scenarios/19-admin-runs-an-ad-campaign.spec.ts`, P5-PL-04; passed locally 2026-12-16):** a campaign added in the dialog (a 728 × 90 banner from the library, its description, a path link, "Below the player") shows in that placement on the website. Open: it stopping at its end date.
  - **End date (scenario 19's second test, "a campaign stops at its end, and the ad rules and ads.txt saved in the panel reach the website", `tests/e2e/scenarios/19-admin-runs-an-ad-campaign.spec.ts`; passed locally 2026-12-16):** a campaign added in the dialog with **Ends** a whole minute one to two minutes ahead shows under the player while it runs; once that minute has passed, and not before, the game page has no ad.

  - **Tests (passed in CI, 2026-12-16):** run 49839448574 (commit 4692708), job "Browser tests (scenarios, all browsers)": both tests of scenario 19 passed; the admin panel jobs (role matrix, `advertising.spec.ts`, the unit tests) passed in the same run.
### Rules and per-game control
  - **Plan change (P4-PL-05 review, 2026-12-16):** this plan allows "https or an internal page" as a target, P5-BE-05 allows `https` only: pick one. Pick the image by media id with `MediaFormField` (decision 0026).
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md) point 10):** an `https://` URL or a path on our own site.

- [x] **P5-AD-06 — Global ad rules**
  - **Do:** Build `/ads/settings`: interstitial frequency limits (minimum time between, maximum per
    session), switches for pre-game and mid-game ads, default per-game behaviour. Limits have safe minimums
    the UI will not go below.
  - **Where:** `features/ads/` (rules), `app/(panel)/ads/settings/`
  - **Depends on:** backend ad rules endpoints.
  - **Done when:** changed limits are returned by the public ad configuration.
  - **Tests:** component — values below the safe minimum are rejected with the reason.
  - **Plan change (P4-PL-05 review, 2026-12-16):** save through `/v1/admin/ads/settings` with `ads.manage` (see P5-BE-06), not the System settings screen.
  - **Built so far (2026-12-16):** `/ads/settings` (`AdRulesScreen`, `ads.manage`): test mode, ads at the game's breaks, an ad before the game starts, the shortest gap between interstitials (at least `INTERSTITIAL_MIN_GAP_SECONDS`, shown in minutes as typed) and the most per visit (1 to `INTERSTITIAL_MAX_PER_SESSION_LIMIT`), each refused below its minimum with the reason. Component tests pass (`ad-settings-screens.test.tsx`). Open: the check that the public ad configuration returns the new limits (P5-AD-11).
  - **End to end (scenario 19's second test, "a campaign stops at its end, and the ad rules and ads.txt saved in the panel reach the website", `tests/e2e/scenarios/19-admin-runs-an-ad-campaign.spec.ts`; passed locally 2026-12-16):** the gap (420 s) and the most per visit (2) saved on **Ad rules** are what `GET /v1/ads/config` answers in `inGame`.

  - **Tests (passed in CI, 2026-12-16):** run 49839448574 (commit 4692708), job "Browser tests (scenarios, all browsers)": both tests of scenario 19 passed; the admin panel jobs (role matrix, `advertising.spec.ts`, the unit tests) passed in the same run.
- [x] **P5-AD-07 — Game Advertising tab**
  - **Do:** Add the Advertising tab to the game editor: ads on or off for this game, in-game ads allowed
    (only when the game's SDK capabilities support them), interstitial frequency override, child-directed
    content flag that restricts personalised ads.
  - **Where:** `features/games/components/game-ads-form.tsx`, `app/(panel)/games/[gameId]/advertising/`
  - **Depends on:** P5-AD-06
  - **Done when:** turning ads off for one game removes ads from its page only.
  - **Tests:** component — in-game options disabled with an explanation when the game lacks the capability;
    save gated by `ads.manage`.
  - **Built so far (2026-12-16):** the **Advertising** tab (`GameAdvertisingTab` in `features/games/components/game-ads-form.tsx`, last in the tab bar): the game's own ads switch, saved with `games.edit` or `ads.manage` (`tabEditRule('advertising')`), and what the game asks for through the SDK, read only, with a link to the Game configuration tab; a game made for children points to its age classification on the Basic tab. No child-directed flag and no frequency override (decision 0027 point 11). Component tests pass (`game-ads-form.test.tsx`: capabilities read only, save for `ads.manage` and `games.edit`, read only for a viewer and in the bin) and the Playwright test `tests/advertising.spec.ts` passes: an Advertising Manager turns one game's ads off against the real API. Open: the public page check (frontend Phase 5).
  - **End to end (scenario 19, `tests/e2e/scenarios/19-admin-runs-an-ad-campaign.spec.ts`, P5-PL-04; passed locally 2026-12-16):** "Show ads on this game" turned off and saved removes the ad from that game's page; another game's page keeps it.

  - **Tests (passed in CI, 2026-12-16):** run 49839448574 (commit 4692708), job "Browser tests (scenarios, all browsers)": both tests of scenario 19 passed; the admin panel jobs (role matrix, `advertising.spec.ts`, the unit tests) passed in the same run.
### Compliance
  - **Plan change (P4-PL-05 review, 2026-12-16):** the game editor allows `games.edit`, plus `seo.manage` on the SEO tab (`features/games/lib/editor-tabs.ts`), and the Advertising Manager has no `games.edit`: add an `advertising` tab to `GameEditorTab` with an edit rule of `games.edit` or `ads.manage`. Drop the child-directed flag (it is `ageClassification`, on the Basic tab), add the frequency override to P5-BE-09 or remove it, and link to the ad capability switches already on the Game configuration tab.
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md) point 11):** no child-directed flag and no frequency override.

- [x] **P5-AD-08 — ads.txt**
  - **Do:** Build `/ads/ads-txt`: plain-text editor, line-by-line validation, suggested lines from enabled
    providers, "what is live now" view, link to the public file.
  - **Where:** `features/ads/` (ads-txt), `app/(panel)/ads/ads-txt/`
  - **Depends on:** backend ads.txt endpoints.
  - **Done when:** the public `ads.txt` matches what was saved.
  - **Tests:** component — malformed lines flagged with line numbers; saving an empty file needs confirmation.
  - **Built so far (2026-12-16):** `/ads/ads-txt` (`AdsTxtScreen`, `ads.manage`): the editor with each broken line listed as typed ("Line N: …", `adsTxtProblems`), Google's suggested lines with **Add this line**, "What is live now" and a link to the public `/ads.txt`; saving a file with no lines asks first. Component tests pass (`ad-settings-screens.test.tsx`). Open: the check that the public `ads.txt` matches (P5-AD-11).
  - **End to end (scenario 19's second test, "a campaign stops at its end, and the ad rules and ads.txt saved in the panel reach the website", `tests/e2e/scenarios/19-admin-runs-an-ad-campaign.spec.ts`; passed locally 2026-12-16):** the file saved on **ads.txt** (a comment and one Google line) is what the website's `/ads.txt` serves.

  - **Tests (passed in CI, 2026-12-16):** run 49839448574 (commit 4692708), job "Browser tests (scenarios, all browsers)": both tests of scenario 19 passed; the admin panel jobs (role matrix, `advertising.spec.ts`, the unit tests) passed in the same run.
- [ ] **P5-AD-09 — Consent settings**
  - **Do:** Build `/ads/consent`: which Google-certified consent tool is used and its identifier, regions
    where consent is required, behaviour when consent is missing (non-personalised or no ads), rules for
    child-directed content.
  - **Where:** `features/ads/` (consent), `app/(panel)/ads/consent/`
  - **Depends on:** backend consent settings; owner's choice of consent tool.
  - **Done when:** the public site reads these settings.
  - **Tests:** component — identifier pattern; cannot enable personalised ads for required regions without a
    consent tool configured.
  - **Built so far (2026-12-16):** `/ads/consent` (`AdConsentScreen`, `ads.manage`): ask for consent, the tool (`NONE`, or `STUB` labelled "Test banner (development only, not Google-certified)"), its id when a tool is chosen (pattern checked), and what provider ads do without consent; turning **Ask for consent** off asks first. Component tests pass (`ad-settings-screens.test.tsx`). Still blocked on the owner's choice of a Google-certified tool.

  - **Blocked (2026-12-16):** built and tested with the `STUB` test banner; the real tool waits for the owner's choice of a Google-certified consent tool (Blocked items below).
### Reports
  - **Plan change (P4-PL-05 review, 2026-12-16):** save through `/v1/admin/ads/settings` with `ads.manage` (see P5-BE-06).

- [ ] **P5-AD-10 — Advertising reports screen**
  - **Do:** Build `/ads/reports` against the report schema: date range, breakdown by date, placement, game,
    device and country where available; metrics impressions, requests, fill rate, clicks, CTR, CPM, RPM,
    estimated earnings. Provider numbers are labelled "Reported by <provider>". Zappyo's own placement counts
    are shown in a separate, clearly labelled section. With no provider data, show the honest empty state:
    "Revenue reports appear here after the ad provider approves the site and reporting is connected." Never
    show invented numbers.
  - **Where:** `features/ads/` (reports), `app/(panel)/ads/reports/`
  - **Depends on:** Phase 7 chart and date-range building blocks may not exist yet — build the minimal
    versions here and reuse them in Phase 7; backend reporting endpoints (blocked).
  - **Done when:** the empty state and the Zappyo-counts section work; the provider section works against
    recorded sample responses in tests only.
  - **Tests:** component — provider and platform numbers are never summed or mixed; empty state without
    data; each breakdown hides when the provider does not supply it.
  - **Built so far (2026-12-16):** `/ads/reports` (`AdReportsScreen`): the last 28 days by default, from and to dates (a broken range is said and not asked for), split by day, placement, game, device or country; "Reported by <provider>", the totals and one row per key, `—` where the provider sent nothing. While `status` is `WAITING_FOR_PROVIDER_APPROVAL` it shows exactly "Revenue reports appear here after the ad provider approves the site and reporting is connected." and no number. Our own counts are left to Phase 7 and never added in. Component tests pass (`reports-screen.test.tsx`, `report-format.test.ts`). Provider data stays blocked.

  - **Blocked (2026-12-16):** the screen, its empty state and the provider section against recorded responses are built and tested; real provider numbers wait for approval and reporting access (P5-BE-11).
### End-to-end
  - **Plan change (P4-PL-05 review, 2026-12-16):** Zappyo collects no ad outcomes until Phase 7 and the panel has no date-range or chart component yet: show the honest empty state and leave our own counts to Phase 7.

- [x] **P5-AD-11 — Phase 5 end-to-end suite**
  - **Do:** Spec scenarios 19 (configure a placement in test mode and see it reserved and rendered on the
    public page; disable it and see it gone) and 23 (with the provider blocked, the game still loads and
    plays). Also: emergency switch removes all ads; per-game off; a campaign appears and expires. Extend the
    role matrix (Advertising Manager). Assert the admin panel loads no ad provider script on any ads screen.
  - **Where:** `tests/e2e/admin/`
  - **Depends on:** all steps above; frontend Phase 5.
  - **Done when:** the suite passes in CI using test mode and internal promos (no real ad account needed).
  - **Tests:** this step is the tests.
  - **Plan change (P4-PL-05 review, 2026-12-16):** there is no `tests/e2e/admin/`: admin-only checks (the role matrix in `apps/admin/tests/role-matrix.spec.ts`, no ad scripts on admin screens) go in `apps/admin/tests/`, and scenarios 19 and 23 belong to P5-PL-04.
  - **Built so far (2026-12-16):** `tests/role-matrix.spec.ts` now covers the ads screens, the provider settings page, a game's Advertising tab, the ads API reads (status for everyone; the rest for `ads.view`; a game's ads for `games.view`) and the Advertising group of the sidebar for each role; `tests/advertising.spec.ts` opens every ads screen and a game's Advertising tab and asserts that no script and no request reaches an ad host, that each screen reads its data without an error, and that each passes axe. Both pass on Desktop Chromium against the real API (2026-12-16). Open: the emergency switch, a campaign appearing and expiring, and the public checks of the steps above, with the frontend Phase 5 (scenarios 19 and 23 are P5-PL-04).
  - **Scenarios 19 and 23 built (P5-PL-04, 2026-12-16, passed locally):** see the four notes above and [../../plans/phase-5-advertising.md](../../plans/phase-5-advertising.md) P5-PL-04. Open here: a campaign expiring, and the public checks of the ad rules and `ads.txt` from the panel.
  - **Built (2026-12-16):** the last three, in scenario 19's second test, "a campaign stops at its end, and the ad rules and ads.txt saved in the panel reach the website", `tests/e2e/scenarios/19-admin-runs-an-ad-campaign.spec.ts`; passed locally 2026-12-16; the placement is set up by `fillWithOurPromotions` (`tests/e2e/fixtures/ads.ts`), as the first test drives that screen. With the role matrix and `advertising.spec.ts` above and the first test, every check this step lists is written. To tick once they pass in CI.

  - **Tests (passed in CI, 2026-12-16):** run 49839448574 (commit 4692708), job "Browser tests (scenarios, all browsers)": both tests of scenario 19 passed; the admin panel jobs (role matrix, `advertising.spec.ts`, the unit tests) passed in the same run.
## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Identifier patterns, campaign status calculation, format/placement compatibility, ads.txt line validation | Vitest |
| Integration | Provider, placement, unit, campaign and rule changes against the real API (through the end-to-end environment) | Playwright |
| End-to-end | Scenarios 19 and 23; emergency switch; per-game off; campaigns; no ad scripts in the admin panel | Playwright |
| Manual checks | With real accounts once approved: provider connection status, test ads on the public site, consent banner by region | — |

## Definition of done

- [x] All steps ticked, except those listed as blocked below.
- [x] All tests listed above pass in CI.
- [x] Lint and type-check pass.
- [x] Features are labelled honestly in kyp: implemented, tested, or blocked on provider approval.
- [x] kyp docs updated: [../screens.md](../screens.md), [../roles-and-permissions.md](../roles-and-permissions.md),
      [../security.md](../security.md).

## Docs to update when this plan is finished

- [../screens.md](../screens.md) — final provider and placement fields; reports status.
- [../README.md](../README.md), [README.md](./README.md) and the root roadmap — status, with the blocked items named.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P5-AD-10 (provider data) | AdSense and H5 Games Ads approval of the live site, then authorised reporting API access | 2026-12-04 |
| P5-AD-02 (real connection status) | The owner's ad accounts and publisher identifiers | 2026-12-04 |
| P5-AD-09 | The owner's choice of Google-certified consent tool | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-16 | Notes from the Phase 4 review (P4-PL-05) on P5-AD-01, 02, 05, 06, 07, 09, 10 and 11: the top bar's real place, `SecretField`, the ads settings route, the game Advertising tab's permission, no own report counts before Phase 7, and where the checks go. |
| 2026-12-16 | Reviewed at phase start (P5-PL-01): decisions from decision 0027 on P5-AD-02, 05 and 07 (three provider cards, campaign targets, no per-game child-directed flag or frequency override). |
| 2026-12-16 | P5-AD-01 to P5-AD-11 built against the Phase 5 API: every ads screen, the top-bar chips, the game Advertising tab, the role matrix and the no-ad-script check. P5-AD-02 and P5-AD-04 ticked; the others wait for their public-site or end-to-end checks, P5-AD-09 and P5-AD-10 for the owner and the providers. |
| 2026-12-16 | End-to-end notes on P5-AD-01, 03, 05, 07 and 11 from scenario 19 (P5-PL-04). |
| 2026-12-16 | Scenario 19's second test (a campaign's end, the ad rules and `ads.txt` from the panel on the website): notes on P5-AD-05, 06, 08 and 11, passed locally. |
| 2026-12-16 | P5-AD-01, 03, 05, 06, 07, 08 and 11 done: their end-to-end checks passed in CI (run 49839448574). P5-AD-09 and P5-AD-10 marked Blocked. Status Blocked. |
