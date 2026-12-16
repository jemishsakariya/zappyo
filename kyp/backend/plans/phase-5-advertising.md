# Phase 5 — Advertising and Monetization · Backend

| | |
|---|---|
| **Status** | Blocked (P5-BE-11 waits for provider approval and reporting access; every other step is done) |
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

- [x] **P5-BE-02 — Provider configuration**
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
  - **Built (2026-12-16):** `apps/api/src/modules/advertisements/providers.service.ts`, `ads.rules.ts` (`checkProvider`), routes in
    `ads.admin-routes.ts`. The provider schemas are the P5-BE-01 contracts (`AD_PROVIDER_PUBLIC_CONFIG`,
    `AD_PROVIDER_SECRET_FIELDS`); secrets go through the Phase 1 secret box into
    `ad_providers.secret_config_encrypted`, shown as `{ isSet }` only. Switching on with a required field
    empty is `422 AD_PROVIDER_INCOMPLETE` with the fields in `details`. `test-connection` stores its result
    without moving `updatedAt` and refreshes nothing; a changed public value resets it to `NOT_CHECKED`.
    The audit entry names secrets under `encryptedFields.set` and `.cleared`.
  - **Tests (passed, 2026-12-16):** unit (`ads.rules.test.ts`) — stored values over defaults, a broken row
    read as the defaults, Google's `ads.txt` line found whatever its spaces, case or comment, the check of
    each provider. Integration (`ads-inventory.integration.test.ts`, providers) — the three seeded providers
    off; a bad publisher id, an unknown field, an unknown secret and an unknown provider refused; switching
    on with an empty field refused with the list; saving refreshes `ads` and `settings`; secrets write-only
    and only named in the audit log; `test-connection` stored. `ads-secrets.integration.test.ts` — a marked
    value in every secret appears in no public answer, admin read or audit entry. `ads-settings.integration.test.ts`
    (permissions) — `ads.view` reads every ads screen and changes nothing, no `ads.view` is `403`, no session
    `401`. The provider schemas' unit tests are P5-BE-01's (`packages/validation/src/ads/ads.test.ts`).

- [x] **P5-BE-03 — Placements**
  - **Do:** CRUD for named placements: page types, devices, format, reserved width and height, enabled.
    Placement keys the website depends on cannot be deleted, only disabled.
  - **Where:** `apps/api/src/modules/advertisements/placements.*`.
  - **Depends on:** P5-BE-01.
  - **Done when:** placements can be turned on and off per page type and device.
  - **Tests:** integration — key format; reserved size required for display formats; system placement
    delete refused; permission refusals.
  - **Plan change (P4-PL-05 review, 2026-12-16):** any `homepage.manage` admin can type any key into an `AD_SLOT` section (`homepage.schemas.ts`, a pattern check only). Either check the key against the `home` placements or record that an unknown key draws nothing, which is what the website's `placementOf` already does.
  - **Built (2026-12-16):** `apps/api/src/modules/advertisements/placements.service.ts`, routes in `inventory.admin-routes.ts`. A system
    placement may only narrow its page types (`400` names the others) and is never deleted
    (`422 SYSTEM_PLACEMENT`); a placement an admin adds shows on `home` only; `filledBy` must serve display
    ads; a key in use is `409 ALREADY_EXISTS`. **`AD_SLOT` keys:** the homepage section keeps its pattern
    check only. A key that matches no enabled placement draws nothing (the website's `placementOf`, and the
    public configuration lists enabled placements only), so no cross-check was added.
  - **Tests (passed, 2026-12-16):** unit (`ads.rules.test.ts`) — page types narrow, never widen; only a
    display provider fills a placement. Integration (`ads-inventory.integration.test.ts`, placements) — the
    six system placements with their allowed page types; narrowing allowed, widening refused; system
    placement delete refused; a homepage placement created, its key kept unique, deleted, each change
    audited and refreshing `ads`. Permission refusals in `ads-settings.integration.test.ts`. Key format and
    sizes are the P5-BE-01 contract tests.

- [x] **P5-BE-04 — Ad units**
  - **Do:** CRUD linking a provider's unit id to a placement, or to an in-game format. Refuse a format the
    provider does not support. Validate unit id formats per provider.
  - **Where:** `apps/api/src/modules/advertisements/units.*`.
  - **Depends on:** P5-BE-02, P5-BE-03.
  - **Done when:** each placement can be filled by an enabled unit.
  - **Tests:** unit — provider/format compatibility table. Integration — rewarded unit on a provider without
    rewarded support refused; unit of a disabled provider is absent from public config.
  - **Built (2026-12-16):** `apps/api/src/modules/advertisements/units.service.ts`, `ads.rules.ts` (`unitProblemOf`). The provider must
    serve the format; `internal_promo` has no units; an AdSense unit needs a 10-digit slot id; an H5 Games
    Ads unit has none; only a display unit links to a placement, one per placement
    (`409 PLACEMENT_HAS_UNIT`). There is no rewarded-capable display provider to refuse: H5 Games Ads serves
    the in-game formats, AdSense display only.
  - **Tests (passed, 2026-12-16):** unit (`ads.rules.test.ts`, the provider and format table) — every
    refused provider, format, unit id and placement combination with its field path. Integration
    (`ads-inventory.integration.test.ts`, ad units and public configuration) — an AdSense unit linked, a
    second unit in the same placement refused; each bad combination refused; an in-game unit in a placement
    refused; the placement is in the public configuration only while its provider is on and its unit
    enabled.

- [x] **P5-BE-05 — Campaigns (internal promos and direct sponsors)**
  - **Do:** CRUD with image from the media library, `https` target URL, alt text, start and end dates,
    priority, placement. Campaigns are served by the `internal` and `direct` providers.
  - **Where:** `apps/api/src/modules/advertisements/campaigns.*`.
  - **Depends on:** P5-BE-03, P2-BE-07.
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md)):** both kinds (`PROMO`, `SPONSOR`) are served by `internal_promo`; the target is an `https://` URL or a path on our site.
  - **Done when:** an admin can run a house banner in any placement for a date range.
  - **Tests:** integration — outside its dates a campaign is absent; end before start refused; priority
    decides between two active campaigns; non-`https` target refused.
  - **Built (2026-12-16):** `apps/api/src/modules/advertisements/campaigns.service.ts`. `PUT` replaces the whole campaign with a stale
    check; the image must be a ready library image (kind `IMAGE`); every placement must exist; the status
    comes from `campaignStatusAt`; the list is paginated with a `status` filter and `sort`
    (`ListAdCampaignsQuerySchema`, added to the contracts). A campaign's image is listed among the image's
    uses (`AD_CAMPAIGN`), so it cannot be deleted while used. Per decision 0027, campaigns that have not
    ended go to the public configuration with their dates and the website applies them.
  - **Tests (passed, 2026-12-16):** unit (`public-config.builder.test.ts`) — ended or switched-off
    campaigns left out, the highest priority first. Integration (`ads-inventory.integration.test.ts`,
    campaigns) — create, replace (stale check) and delete, each audited and refreshing `ads`; an unready
    image, a GIF, a plain `http` link, an end before the start and an unknown placement refused; the list
    by status, newest start first; the public configuration fills an internal placement with the
    campaigns that have not ended, highest priority first. `packages/validation/src/ads/ads.test.ts` — the
    list query's defaults and refusals.

- [x] **P5-BE-06 — Global ad settings and consent settings**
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
  - **Built (2026-12-16):** `apps/api/src/modules/advertisements/ads-settings.service.ts` on the settings engine (`saveGroup`, which now
    takes the audit action, summary and extra details of the ads routes): `/v1/admin/ads/settings`,
    `/consent`, `/switch` (a reason always, audited `ads.switched_off` / `ads.switched_on`), `/status`
    (any signed-in admin, for the top bar) and `/overview`. `/v1/admin/settings/ads` and `/consent` keep
    working for `settings.manage`. `tagsForSettingsChange` maps both groups to `settings` and `ads`.
  - **Tests (passed, 2026-12-16):** integration (`ads-settings.integration.test.ts`) — test mode, limits
    and breaks read and saved; a stale save, a gap below the minimum and an unknown field refused; the
    switch off with a reason empties the public configuration and back on; a reason always needed; the
    status for every signed-in admin; consent saved, refreshing `ads` and `settings`; the overview counts.
    Unit (`cache-tag-rules.test.ts`) — `ads` and `consent` refresh `settings` and `ads`. The schemas and
    limits are P5-BE-01's tests.

- [x] **P5-BE-07 — Public ad config endpoint**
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
  - **Built (2026-12-16):** the pure builder `apps/api/src/modules/advertisements/public-config.builder.ts` (`buildPublicAdsConfig`) and
    `public-ads.service.ts`; `GET /v1/ads/config` (no query) in `ads.routes.ts`, cached in Redis
    (`ads:config`, group `ads`), `503` in maintenance mode. Emergency off answers `ADS_OFF_CONFIG` with the
    consent settings; providers only while on (no publisher id for `internal_promo`); a placement only
    while on and filled (an enabled AdSense unit with a publisher id, or running/future campaigns); test
    mode lists every enabled placement and offers both in-game formats; otherwise `inGame` offers the
    enabled H5 Games Ads units' formats while H5 Games Ads is on with a publisher id and a break is allowed.
    Per-game and device rules are not in this answer (decision 0027): the public game carries
    `isAdsEnabled` and `ageClassification`, and every device's sizes are listed.
  - **Tests (passed, 2026-12-16):** unit (`public-config.builder.test.ts`, 12 cases) — provider off,
    placement off, no unit, disabled unit, no publisher id, nothing filling it, campaigns ended or off,
    internal promotions off, emergency off, test mode, in-game formats on and off. Integration
    (`ads-settings.integration.test.ts`, `ads-inventory.integration.test.ts`) — cached in Redis and
    refreshed by an ad change; closed in maintenance mode; the AdSense, internal, test-mode and in-game
    answers. `ads-secrets.integration.test.ts` — no stored secret value in the answer.

- [x] **P5-BE-08 — `ads.txt`**
  - **Do:** Store lines in settings; validate each line's format (domain, account id, relationship,
    optional authority id); admin read and save; public `GET /v1/ads/ads-txt` as plain text.
  - **Where:** `apps/api/src/modules/advertisements/ads-txt.*`.
  - **Depends on:** P5-BE-06.
  - **Done when:** the website can serve `/ads.txt` from this endpoint.
  - **Tests:** unit — line validator with good and bad lines, comments and blank lines. Integration — saved
    lines returned exactly; change audit-logged and cache refreshed.
  - **Plan change (P4-PL-05 review, 2026-12-16):** the website's server calls to the new public routes send `X-Website-Secret` (BE-0025). In maintenance these routes answer `503` (`settings.maintenance-mode.ts`), which is fine as the website shows its maintenance page then. State both in the step.
  - **Built (2026-12-16):** stored in the `ads` settings group (`adsTxt`); admin `GET` and `PUT
    /v1/admin/ads/ads-txt` (stale check; `suggestedLines` holds Google's line for each Google provider with
    a publisher id); public `GET /v1/ads/ads-txt` as `text/plain; charset=utf-8`, `404` while empty, cached
    in Redis (`ads:txt`), `503` in maintenance mode; the website calls it with `X-Website-Secret`.
  - **Tests (passed, 2026-12-16):** integration (`ads-settings.integration.test.ts`, ads.txt) — `404`
    while none is saved; saved lines served exactly as plain text, audited and refreshing `ads`; a broken
    line refused and named; Google's suggested line. The line validator's unit tests are P5-BE-01's.

- [x] **P5-BE-09 — Game-level ad fields**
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
  - **Built (2026-12-16):** `apps/api/src/modules/advertisements/game-ads.service.ts`: `GET` and `PUT /v1/admin/games/{gameId}/ads`, read
    with `ads.view` or `games.view`, saved with `ads.manage` or `games.edit` (checked in the service, like
    the category tree). A save is a game edit through `runGameChange` (stale check, moves `updatedAt`,
    refreshes `game:{slug}` while public), audited `games.ads_updated`. `/play` is not filtered (decision
    0027).
  - **Tests (passed, 2026-12-16):** integration (`ads-reports-and-games.integration.test.ts`, a game's ads
    switch) — turning ads off saves, moves `updatedAt`, refreshes `game:{slug}`, writes the audit entry and
    shows in the public game; a stale save `409`; an unknown game `404`; the capabilities come from the
    runtime config; each of the four permissions reads or saves as intended and others get `403`.

- [x] **P5-BE-10 — Reporting model and endpoint shell**
  - **Do:** Build `GET /v1/admin/ads/reports` over `ad_reporting_snapshots` with date, placement, game,
    device and country filters and the derived values (fill rate, CTR, RPM) calculated from stored counts.
    While no provider data exists it returns an empty result with `status: "WAITING_FOR_PROVIDER_APPROVAL"`.
    Keep provider-reported numbers separate from our own analytics.
  - **Where:** `apps/api/src/modules/advertisements/reports.*`.
  - **Depends on:** P5-BE-01.
  - **Done when:** the admin panel can show the report screen with an honest empty state.
  - **Tests:** unit — derived metrics, including division by zero. Integration — filters over seeded test
    snapshots; empty state when there is no data.
  - **Built (2026-12-16):** `apps/api/src/modules/advertisements/reports.service.ts` and `ads.repository.ts` (`sumSnapshots`: one SQL sum
    per breakdown, from a fixed list of columns). `WAITING_FOR_PROVIDER_APPROVAL` with zero totals while no
    snapshot was ever stored; afterwards `READY`, also when the filters match nothing. Derived values from
    `adReportMetrics`. Only stored provider numbers; nothing is estimated.
  - **Tests (passed, 2026-12-16):** integration (`ads-reports-and-games.integration.test.ts`, the ad
    report) — the empty state; sums by date, placement, game, device and country over seeded snapshots with
    every filter, rates `null` where they would divide by zero; a range outside the dates left out; a
    start after the end, more than 366 days, an unknown breakdown, a bad country and no dates refused. The
    derived metrics' unit tests are P5-BE-01's.

- [ ] **P5-BE-11 — Provider report fetching** *(blocked)*
  - **Do:** `fetch-ad-reports` job per provider using its authorised reporting API; store snapshots
    idempotently per date; show connection status and last fetch time.
  - **Where:** `apps/worker/src/analytics/fetch-ad-reports.job.ts`, provider adapters.
  - **Depends on:** P5-BE-10 and provider approval.
  - **Done when:** yesterday's provider numbers appear in the report without manual work.
  - **Tests:** integration with recorded provider responses — idempotent per date; provider outage retried
    and reported, never filled with made-up numbers.

- [x] **P5-BE-12 — Cache tags and audit for ads**
  - **Do:** Tag-mapping for every ad write path (`ads`), Redis cache clearing, audit entries for every
    change including the emergency switch.
  - **Where:** `apps/api/src/modules/advertisements/`.
  - **Depends on:** P3-BE-07 and the steps above.
  - **Done when:** any ad change reaches the website without a deploy.
  - **Tests:** integration — each write path queues the `ads` tag and writes an audit entry.
  - **Plan change (P4-PL-05 review, 2026-12-16):** the `ads` cache tag exists in `packages/validation/src/web-cache/cache-tags.ts`; nothing uses it yet. This step adds the API's mapping (`cachedReadGroupsFor`) and the invalidations.
  - **Built (2026-12-16):** `apps/api/src/modules/advertisements/ads.changes.ts` (`tagsForAdsChange`: inventory → `ads`; provider → `ads`
    and `settings`, with the public settings read thrown away by name), the `ads` read group in
    `common/cache/cached-reads.ts` mapped from the `ads` tag, `ads` and `consent` in
    `tagsForSettingsChange`, and the `ads.*` and `games.ads_updated` audit actions. Every write is audited;
    secrets appear only as names.
  - **Tests (passed, 2026-12-16):** each write path in `ads-settings.integration.test.ts` and
    `ads-inventory.integration.test.ts` checks the queued tags and its audit entry; `test-connection`
    queues none. Unit — `ads.rules.test.ts` (`tagsForAdsChange`), `cached-reads.test.ts` (the `ads`
    group), `cache-tag-rules.test.ts`.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Provider schemas, provider/format compatibility, config builder for every rule, `ads.txt` validator, derived report metrics | Vitest |
| Integration | Provider, placement, unit and campaign management, secrets never exposed, date windows, emergency switch, public config correctness and caching, per-game rules, report filters and empty state | Vitest + real Postgres/Redis |
| End-to-end | Scenarios 19 and 23 are owned by P5-PL-04 | Playwright |
| Manual checks | Compare the public config response with the admin settings for three page types on desktop and mobile | — |

## Definition of done

- [x] All steps ticked, except those listed as blocked.
- [x] All tests listed above pass in CI.
- [x] Lint and type-check pass.
- [x] A test proves no secret value can appear in any public response (`ads-secrets.integration.test.ts`).
- [x] kyp docs updated (list below).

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
| 2026-12-16 | P5-BE-02 to P5-BE-10 and P5-BE-12 built and tested: the `advertisements` module (providers, placements, units, campaigns, ad and consent settings with the emergency switch, the public configuration and `ads.txt`, a game's ads switch, the report, cache tags and audit). P5-BE-03: an unknown `AD_SLOT` key draws nothing, no cross-check. New contracts: error codes `AD_PROVIDER_INCOMPLETE`, `SYSTEM_PLACEMENT`, `PLACEMENT_HAS_UNIT`; `ListAdCampaignsQuerySchema`; media use `AD_CAMPAIGN`. |
| 2026-12-16 | Phase review (P5-PL-05): the integration and unit tests pass in CI (run 49839448574); status Blocked on P5-BE-11 only. |
