# Phase 5 — Advertising and Monetization · Admin panel

| | |
|---|---|
| **Status** | In progress |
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

- [ ] **P5-AD-01 — Ads overview and emergency switch**
  - **Do:** Build `/ads`: cards for each provider's state, test mode, consent status and counts of enabled
    placements. Add the **Turn all ads off** switch: typed confirmation and a required reason; turning ads
    back on also confirms. Add the top-bar chips **Ads off** and **Test mode**, visible on every screen while active.
  - **Where:** `features/ads/`, `app/(panel)/ads/page.tsx`, `components/layout/top-bar.tsx`
  - **Depends on:** Phase 1 building blocks; backend ad settings endpoints.
  - **Done when:** using the switch removes ads from the public site within seconds and gameplay is unaffected.
  - **Tests:** component — typed confirmation and reason required; switch hidden without `ads.manage`; chips
    appear while active. End-to-end — covered in P5-AD-11.

### Providers, placements, units
  - **Plan change (P4-PL-05 review, 2026-12-16):** there is no `components/layout/top-bar.tsx`: the top bar is in `components/layout/panel-shell.tsx`, filled through its `topBarEnd` slot. Decide which permission may read the status for the chips, since not every role has `ads.view`.

- [ ] **P5-AD-02 — Providers**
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

- [ ] **P5-AD-03 — Placements**
  - **Do:** Build `/ads/placements`: table (name, page type, position, device, reserved size, enabled, filled
    by) and an edit dialog. Placement names come from the registry the public site knows; an admin can
    enable, disable, target devices and pages, and choose what fills each one. Show a small page diagram
    marking where the placement sits.
  - **Where:** `features/ads/` (placements), `app/(panel)/ads/placements/`
  - **Depends on:** P5-AD-02; backend placement endpoints; frontend placement registry.
  - **Done when:** disabling a placement removes its slot from the public page without layout shift elsewhere.
  - **Tests:** component — four states; a placement cannot be filled by a disabled provider; device targeting saves.

- [ ] **P5-AD-04 — Ad units**
  - **Do:** Build `/ads/units`: table (provider, unit id, format, linked placements) and dialog. The format
    limits which placements the unit can fill (an ordinary display unit can never be chosen for an
    interstitial or rewarded slot).
  - **Where:** `features/ads/` (units), `app/(panel)/ads/units/`
  - **Depends on:** P5-AD-02
  - **Done when:** a unit can be created and linked to a compatible placement.
  - **Tests:** component — unit id pattern per provider; incompatible format and placement pairs are not offered.

- [ ] **P5-AD-05 — Campaigns and internal promos**
  - **Do:** Build `/ads/campaigns`: table (name, type: sponsorship or internal promo, placements, start, end,
    status) and form: name, image from the media library with required sizes, target link (https or an
    internal page), placements, start and end dates, enabled. Status is calculated: scheduled, running, ended.
  - **Where:** `features/ads/` (campaigns), `app/(panel)/ads/campaigns/`
  - **Depends on:** P5-AD-03, Phase 2 media picker.
  - **Done when:** a running campaign shows in its placement on the public site and stops at its end date.
  - **Tests:** component — end must be after start; overlapping campaigns on one placement show a warning
    with the rule that decides which one shows.

### Rules and per-game control
  - **Plan change (P4-PL-05 review, 2026-12-16):** this plan allows "https or an internal page" as a target, P5-BE-05 allows `https` only: pick one. Pick the image by media id with `MediaFormField` (decision 0026).
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md) point 10):** an `https://` URL or a path on our own site.

- [ ] **P5-AD-06 — Global ad rules**
  - **Do:** Build `/ads/settings`: interstitial frequency limits (minimum time between, maximum per
    session), switches for pre-game and mid-game ads, default per-game behaviour. Limits have safe minimums
    the UI will not go below.
  - **Where:** `features/ads/` (rules), `app/(panel)/ads/settings/`
  - **Depends on:** backend ad rules endpoints.
  - **Done when:** changed limits are returned by the public ad configuration.
  - **Tests:** component — values below the safe minimum are rejected with the reason.
  - **Plan change (P4-PL-05 review, 2026-12-16):** save through `/v1/admin/ads/settings` with `ads.manage` (see P5-BE-06), not the System settings screen.

- [ ] **P5-AD-07 — Game Advertising tab**
  - **Do:** Add the Advertising tab to the game editor: ads on or off for this game, in-game ads allowed
    (only when the game's SDK capabilities support them), interstitial frequency override, child-directed
    content flag that restricts personalised ads.
  - **Where:** `features/games/components/game-ads-form.tsx`, `app/(panel)/games/[gameId]/advertising/`
  - **Depends on:** P5-AD-06
  - **Done when:** turning ads off for one game removes ads from its page only.
  - **Tests:** component — in-game options disabled with an explanation when the game lacks the capability;
    save gated by `ads.manage`.

### Compliance
  - **Plan change (P4-PL-05 review, 2026-12-16):** the game editor allows `games.edit`, plus `seo.manage` on the SEO tab (`features/games/lib/editor-tabs.ts`), and the Advertising Manager has no `games.edit`: add an `advertising` tab to `GameEditorTab` with an edit rule of `games.edit` or `ads.manage`. Drop the child-directed flag (it is `ageClassification`, on the Basic tab), add the frequency override to P5-BE-09 or remove it, and link to the ad capability switches already on the Game configuration tab.
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md) point 11):** no child-directed flag and no frequency override.

- [ ] **P5-AD-08 — ads.txt**
  - **Do:** Build `/ads/ads-txt`: plain-text editor, line-by-line validation, suggested lines from enabled
    providers, "what is live now" view, link to the public file.
  - **Where:** `features/ads/` (ads-txt), `app/(panel)/ads/ads-txt/`
  - **Depends on:** backend ads.txt endpoints.
  - **Done when:** the public `ads.txt` matches what was saved.
  - **Tests:** component — malformed lines flagged with line numbers; saving an empty file needs confirmation.

- [ ] **P5-AD-09 — Consent settings**
  - **Do:** Build `/ads/consent`: which Google-certified consent tool is used and its identifier, regions
    where consent is required, behaviour when consent is missing (non-personalised or no ads), rules for
    child-directed content.
  - **Where:** `features/ads/` (consent), `app/(panel)/ads/consent/`
  - **Depends on:** backend consent settings; owner's choice of consent tool.
  - **Done when:** the public site reads these settings.
  - **Tests:** component — identifier pattern; cannot enable personalised ads for required regions without a
    consent tool configured.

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

### End-to-end
  - **Plan change (P4-PL-05 review, 2026-12-16):** Zappyo collects no ad outcomes until Phase 7 and the panel has no date-range or chart component yet: show the honest empty state and leave our own counts to Phase 7.

- [ ] **P5-AD-11 — Phase 5 end-to-end suite**
  - **Do:** Spec scenarios 19 (configure a placement in test mode and see it reserved and rendered on the
    public page; disable it and see it gone) and 23 (with the provider blocked, the game still loads and
    plays). Also: emergency switch removes all ads; per-game off; a campaign appears and expires. Extend the
    role matrix (Advertising Manager). Assert the admin panel loads no ad provider script on any ads screen.
  - **Where:** `tests/e2e/admin/`
  - **Depends on:** all steps above; frontend Phase 5.
  - **Done when:** the suite passes in CI using test mode and internal promos (no real ad account needed).
  - **Tests:** this step is the tests.
  - **Plan change (P4-PL-05 review, 2026-12-16):** there is no `tests/e2e/admin/`: admin-only checks (the role matrix in `apps/admin/tests/role-matrix.spec.ts`, no ad scripts on admin screens) go in `apps/admin/tests/`, and scenarios 19 and 23 belong to P5-PL-04.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Identifier patterns, campaign status calculation, format/placement compatibility, ads.txt line validation | Vitest |
| Integration | Provider, placement, unit, campaign and rule changes against the real API (through the end-to-end environment) | Playwright |
| End-to-end | Scenarios 19 and 23; emergency switch; per-game off; campaigns; no ad scripts in the admin panel | Playwright |
| Manual checks | With real accounts once approved: provider connection status, test ads on the public site, consent banner by region | — |

## Definition of done

- [ ] All steps ticked, except those listed as blocked below.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] Features are labelled honestly in kyp: implemented, tested, or blocked on provider approval.
- [ ] kyp docs updated: [../screens.md](../screens.md), [../roles-and-permissions.md](../roles-and-permissions.md),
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
