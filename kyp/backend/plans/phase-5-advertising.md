# Phase 5 — Advertising and Monetization · Backend

| | |
|---|---|
| **Status** | In progress |
| **Area** | Backend |
| **Depends on** | Backend Phase 4 done; platform step P5-PL-01 in [../../plans/phase-5-advertising.md](../../plans/phase-5-advertising.md) (plan review). Real ad units also depend on P5-PL-02 (outside approvals). |
| **Last updated** | 2026-12-16 |

## Goal

Advertising is configured entirely from the admin panel: providers, named placements, ad units, internal and
sponsor campaigns, consent rules, frequency limits, test mode, `ads.txt` and an emergency off switch. The
website gets one safe, public configuration that tells it what to show where. No secret ever leaves the
backend. Revenue reporting is designed but waits for provider approval.

## Read first

- [../api-design.md](../api-design.md) (advertisements), [../database-design.md](../database-design.md) (section 9)
- [../security.md](../security.md) (sections 5, 8), [../caching.md](../caching.md)
- [../../frontend/ads-and-consent.md](../../frontend/ads-and-consent.md) — how the website uses the config
- [../../decisions/0011-monitoring-and-ad-reports-come-later.md](../../decisions/0011-monitoring-and-ad-reports-come-later.md)

## In scope / Out of scope

- **In:** ad tables and seed, provider configuration with encrypted secrets, placements, units, campaigns,
  global ad settings, consent settings, the public ad config endpoint, `ads.txt`, per-game ad rules in the
  config, audit and cache tags, the reporting data model.
- **Out:** loading ad scripts, rendering slots, the consent banner, in-game ad calls through the SDK (all
  frontend); fetching provider reports (blocked — see Blocked items).

## Rules that shape every step

- A provider is a known `key` with its own validated config schema. An admin cannot add an unknown provider
  or paste arbitrary third-party JavaScript anywhere.
- Interstitial, pre-roll, mid-roll and rewarded formats are separate unit formats that only providers
  supporting them may use. They are never built from display units.
- Provider approval is an outside dependency. Until it arrives, everything is built and tested with the
  `internal_promo` provider and test mode (the code-only `test` provider), [decision 0027](../../decisions/0027-phase-5-advertising-rules.md).
- We never invent impressions, clicks or revenue.

## Steps

- [x] **P5-BE-01 — Tables and seed**
  - **Do:** Migration for `ad_providers`, `ad_placements`, `ad_units`, `ad_campaigns`,
    `ad_reporting_snapshots`. Seed provider rows (all disabled) and the default placements the website uses
    (`home_leaderboard`, `game_below_player`, `game_sidebar`, and the list/blog/mobile slots agreed with the
    frontend) with their reserved sizes.
  - **Where:** `packages/database/prisma/`, seed.
  - **Depends on:** P4-BE-01.
  - **Done when:** a fresh install has providers and placements, all off.
  - **Tests:** integration — seed idempotent; placement and provider keys unique; snapshot uniqueness key.
  - **Plan change (P4-PL-05 review, 2026-12-16):** the website already uses `home_leaderboard`, `category_infeed` (every list page), `game_below_player` and `game_sidebar` (`apps/web/features/ads/lib/placements.ts`), and the homepage seed holds an `AD_SLOT` section (`packages/database/src/seed/homepage.ts`). Seed exactly those keys, plus the new `blog_*` keys; `database-design.md` section 9 lists only three and needs `category_infeed`.
  - **Built (2026-12-16):** migration `20261216123857_add_advertising` (six tables, the enums, and checks:
    placement key format, sizes above 0, a campaign's end after its start, only display units in a
    placement); `seedAdvertising` (`packages/database/src/seed/advertising.ts`) in `pnpm db:seed` and the
    test template. The shared contracts for the whole phase are in `packages/validation/src/ads/`
    (`AD_PROVIDER_KEYS`, `SYSTEM_AD_PLACEMENTS`, provider, placement, unit, campaign, settings, `ads.txt`,
    public configuration and report schemas); the `ads` and `consent` settings groups are registered;
    the public game answer gains `isAdsEnabled` and `/v1/settings` gains `adSources`.
  - **Tests (passed, 2026-12-16):** integration (`seed.integration.test.ts`) — the seed creates three
    providers and six system placements off, creates only missing rows again and keeps an admin's
    change; placement and provider keys unique; one report row per provider, day and dimensions. Unit
    (`packages/validation/src/ads/ads.test.ts`, `phase-5-json-schema.test.ts`) — provider formats,
    publisher and slot id patterns, unknown provider fields refused, campaign targets and dates,
    `ads.txt` lines, frequency minimums, derived report metrics, every contract converts to JSON Schema.
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md)):** seed the providers `internal_promo`, `adsense_display` and `h5_games_ads` (all off) and the six system placements `home_leaderboard`, `category_infeed`, `game_below_player`, `game_sidebar`, `blog_list_infeed`, `blog_post_bottom` (off, with their page types and a desktop and a phone size). A placement stores what fills it (a provider key); a campaign may run in several placements (`ad_campaign_placements`).

- [ ] **P5-BE-02 — Provider configuration**
  - **Do:** One Zod schema per provider for its public config (publisher id and other non-secret values)
    and its secret config. List, update, enable and disable providers. Secrets encrypted and write-only.
    Publisher id formats validated. `test-connection` checks what can be checked without the provider's API.
  - **Where:** `apps/api/src/modules/advertisements/providers.*`, `packages/validation/src/advertisements/`.
  - **Depends on:** P5-BE-01, P1-BE-10.
  - **Done when:** an Advertising Manager can enter AdSense and H5 Games Ads ids and switch a provider on.
  - **Tests:** unit — each provider schema, including bad publisher id formats. Integration — secret never
    returned; unknown provider key refused; enabling a provider with incomplete config refused; `ads.view`
    reads, `ads.manage` writes; audit entry hides secret values.
  - **Plan change (P4-PL-05 review, 2026-12-16):** encryption (`apps/api/src/common/crypto/secret-box.ts`) and secret settings fields (`SETTINGS_SECRET_FIELDS`, `site_settings.secret_value_encrypted`) exist since Phase 1: reuse them.

- [ ] **P5-BE-03 — Placements**
  - **Do:** CRUD for named placements: page types, devices, format, reserved width and height, enabled.
    Placement keys the website depends on cannot be deleted, only disabled.
  - **Where:** `apps/api/src/modules/advertisements/placements.*`.
  - **Depends on:** P5-BE-01.
  - **Done when:** placements can be turned on and off per page type and device.
  - **Tests:** integration — key format; reserved size required for display formats; system placement
    delete refused; permission refusals.
  - **Plan change (P4-PL-05 review, 2026-12-16):** any `homepage.manage` admin can type any key into an `AD_SLOT` section (`homepage.schemas.ts`, a pattern check only). Either check the key against the `home` placements or record that an unknown key draws nothing, which is what the website's `placementOf` already does.

- [ ] **P5-BE-04 — Ad units**
  - **Do:** CRUD linking a provider's unit id to a placement, or to an in-game format. Refuse a format the
    provider does not support. Validate unit id formats per provider.
  - **Where:** `apps/api/src/modules/advertisements/units.*`.
  - **Depends on:** P5-BE-02, P5-BE-03.
  - **Done when:** each placement can be filled by an enabled unit.
  - **Tests:** unit — provider/format compatibility table. Integration — rewarded unit on a provider without
    rewarded support refused; unit of a disabled provider is absent from public config.

- [ ] **P5-BE-05 — Campaigns (internal promos and direct sponsors)**
  - **Do:** CRUD with image from the media library, `https` target URL, alt text, start and end dates,
    priority, placement. Campaigns are served by the `internal` and `direct` providers.
  - **Where:** `apps/api/src/modules/advertisements/campaigns.*`.
  - **Depends on:** P5-BE-03, P2-BE-07.
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md)):** both kinds (`PROMO`, `SPONSOR`) are served by `internal_promo`; the target is an `https://` URL or a path on our site.
  - **Done when:** an admin can run a house banner in any placement for a date range.
  - **Tests:** integration — outside its dates a campaign is absent; end before start refused; priority
    decides between two active campaigns; non-`https` target refused.

- [ ] **P5-BE-06 — Global ad settings and consent settings**
  - **Do:** The `ads` settings group: emergency global off switch, global test mode, interstitial frequency
    limits (minimum seconds between, maximum per session), pre-roll on/off. The `consent` group: whether
    consent is required per region, the certified consent tool's public id, default behaviour before
    consent. Every change audit-logged.
  - **Where:** `packages/validation/src/settings/ads.ts`, `consent.ts`, `modules/advertisements/settings.*`.
  - **Depends on:** P1-BE-21.
  - **Done when:** one switch removes every ad from the site within the cache refresh time.
  - **Tests:** unit — schemas and limits. Integration — the off switch empties the public config; changes
    refresh the `ads` tag.
  - **Plan change (P4-PL-05 review, 2026-12-16):** every settings group lives in `packages/validation/src/settings/settings.schemas.ts` (`SETTINGS_GROUPS`, defaults, secret fields) and the seed picks them up, so add `ads` and `consent` there. The generic settings route needs `settings.manage`; follow the SEO pattern (decision 0026: `/v1/admin/seo/settings` with `seo.manage`) with `/v1/admin/ads/settings` and `ads.manage`, and add the `ads` case to `tagsForSettingsChange` (`apps/api/src/modules/settings/settings.cache-tags.ts`).

- [ ] **P5-BE-07 — Public ad config endpoint**
  - **Do:** `GET /v1/ads/config?pageType=&device=&gameSlug=` built from an allowlist of public fields:
    enabled providers with public ids, the placements for that page type and device with their unit or
    campaign, test mode, consent requirements, frequency limits. Apply per-game rules: ads disabled for the
    game, and non-personalised-only when the game's age classification marks it child-directed. Cached in
    Redis.
  - **Where:** `apps/api/src/modules/advertisements/public-config.*`.
  - **Depends on:** P5-BE-02 to P5-BE-06.
  - **Done when:** the website needs no ad logic beyond reading this response.
  - **Tests:** unit — the config builder for each combination (provider off, placement off, device
    mismatch, game ads off, child-directed game, emergency off, test mode). Integration — the response
    never contains a secret (checked against every stored secret value); cache cleared on any ad change;
    unknown `pageType` refused.
  - **Plan change (P4-PL-05 review, 2026-12-16):** a `device=` query clashes with FE-0024: the server cannot know the device and pages are cached by address, so the HTML must be the same for every device. Return every device's rules for a page type and let the website apply them with breakpoint classes. Take `pageType` values from a shared list in `@zappyo/validation` (as decision 0025 does for paths), and tag a per-game answer with `ads` and `game:{slug}`.
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md) point 5):** `GET /v1/ads/config` takes no query and answers for the whole site; per-game rules come from the public game (`isAdsEnabled`, `ageClassification`), and campaigns that have not ended come with their dates for the website to apply.

- [ ] **P5-BE-08 — `ads.txt`**
  - **Do:** Store lines in settings; validate each line's format (domain, account id, relationship,
    optional authority id); admin read and save; public `GET /v1/ads/ads-txt` as plain text.
  - **Where:** `apps/api/src/modules/advertisements/ads-txt.*`.
  - **Depends on:** P5-BE-06.
  - **Done when:** the website can serve `/ads.txt` from this endpoint.
  - **Tests:** unit — line validator with good and bad lines, comments and blank lines. Integration — saved
    lines returned exactly; change audit-logged and cache refreshed.
  - **Plan change (P4-PL-05 review, 2026-12-16):** the website's server calls to the new public routes send `X-Website-Secret` (BE-0025). In maintenance these routes answer `503` (`settings.maintenance-mode.ts`), which is fine as the website shows its maintenance page then. State both in the step.

- [ ] **P5-BE-09 — Game-level ad fields**
  - **Do:** Make `is_ads_enabled` and the SDK ad capabilities (`ADS_INTERSTITIAL`, `ADS_REWARDED`) part of
    the game edit and of `/play` responses. A game gets in-game ad capability only if an enabled provider
    supports that format.
  - **Where:** `apps/api/src/modules/games/`.
  - **Depends on:** P5-BE-04.
  - **Done when:** the game player knows whether a game may request interstitial or rewarded ads.
  - **Tests:** integration — capability absent when no provider supports it; turning ads off for a game
    removes it from that game's config.
  - **Plan change (P4-PL-05 review, 2026-12-16):** mostly built: `games.is_ads_enabled` exists and is copied with a duplicated game, `ADS_INTERSTITIAL` and `ADS_REWARDED` are runtime capabilities (`runtime-config.schemas.ts`), `/v1/games/:slug/play` returns them, and child-directed content is `ageClassification: CHILD_DIRECTED`. What is left: `isAdsEnabled` in the public answer, a per-game ads route open to `ads.manage` or `games.edit` (decision 0025 point 3), and the choice of where enabled providers filter the capabilities (filtering `/play` would refresh every `game:` tag on a provider change).
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md)):** `/play` is not filtered; the public ad configuration lists the in-game formats on offer and the player host checks it with the game's capability.

- [ ] **P5-BE-10 — Reporting model and endpoint shell**
  - **Do:** Build `GET /v1/admin/ads/reports` over `ad_reporting_snapshots` with date, placement, game,
    device and country filters and the derived values (fill rate, CTR, RPM) calculated from stored counts.
    While no provider data exists it returns an empty result with `status: "WAITING_FOR_PROVIDER_APPROVAL"`.
    Keep provider-reported numbers separate from our own analytics.
  - **Where:** `apps/api/src/modules/advertisements/reports.*`.
  - **Depends on:** P5-BE-01.
  - **Done when:** the admin panel can show the report screen with an honest empty state.
  - **Tests:** unit — derived metrics, including division by zero. Integration — filters over seeded test
    snapshots; empty state when there is no data.

- [ ] **P5-BE-11 — Provider report fetching** *(blocked)*
  - **Do:** `fetch-ad-reports` job per provider using its authorised reporting API; store snapshots
    idempotently per date; show connection status and last fetch time.
  - **Where:** `apps/worker/src/analytics/fetch-ad-reports.job.ts`, provider adapters.
  - **Depends on:** P5-BE-10 and provider approval.
  - **Done when:** yesterday's provider numbers appear in the report without manual work.
  - **Tests:** integration with recorded provider responses — idempotent per date; provider outage retried
    and reported, never filled with made-up numbers.

- [ ] **P5-BE-12 — Cache tags and audit for ads**
  - **Do:** Tag-mapping for every ad write path (`ads`), Redis cache clearing, audit entries for every
    change including the emergency switch.
  - **Where:** `apps/api/src/modules/advertisements/`.
  - **Depends on:** P3-BE-07 and the steps above.
  - **Done when:** any ad change reaches the website without a deploy.
  - **Tests:** integration — each write path queues the `ads` tag and writes an audit entry.
  - **Plan change (P4-PL-05 review, 2026-12-16):** the `ads` cache tag exists in `packages/validation/src/web-cache/cache-tags.ts`; nothing uses it yet. This step adds the API's mapping (`cachedReadGroupsFor`) and the invalidations.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Provider schemas, provider/format compatibility, config builder for every rule, `ads.txt` validator, derived report metrics | Vitest |
| Integration | Provider, placement, unit and campaign management, secrets never exposed, date windows, emergency switch, public config correctness and caching, per-game rules, report filters and empty state | Vitest + real Postgres/Redis |
| End-to-end | Scenarios 19 and 23 are owned by P5-PL-04 | Playwright |
| Manual checks | Compare the public config response with the admin settings for three page types on desktop and mobile | — |

## Definition of done

- [ ] All steps ticked, except those listed as blocked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] A test proves no secret value can appear in any public response.
- [ ] kyp docs updated (list below).

## Docs to update when this plan is finished

- [../api-design.md](../api-design.md), [../database-design.md](../database-design.md), [../caching.md](../caching.md).
- [../security.md](../security.md) — which provider values are secret.
- [../jobs-and-worker.md](../jobs-and-worker.md) — state of `fetch-ad-reports`.
- [../README.md](../README.md) — what is implemented, tested and blocked.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P5-BE-11 | AdSense and H5 Games Ads approval of the live site, and access to their reporting APIs | 2026-12-04 |
| P5-BE-02 (real ids only) | The owner's publisher and unit ids. Built and tested with placeholder ids in test mode. | 2026-12-04 |
| P5-BE-06 (consent tool id only) | The owner's choice of Google-certified consent tool | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-16 | Notes from the Phase 4 review (P4-PL-05) on P5-BE-01, 02, 03, 06, 07, 08, 09 and 12: placement keys in use, the secret settings to reuse, the ads settings route, no device query, and what of the game fields and cache tag exists. |
| 2026-12-16 | Reviewed at phase start (P5-PL-01): decisions from decision 0027 on P5-BE-01, 05, 07 and 09 (provider keys, system placements, campaign kinds and targets, one public configuration, in-game formats). |
| 2026-12-16 | P5-BE-01 built and tested: the advertising tables, the seed and the phase's shared contracts. |
