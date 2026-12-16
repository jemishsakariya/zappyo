# Phase 5 — Advertising and Monetization · Frontend

| | |
|---|---|
| **Status** | Blocked (P5-FE-06, 07, 09, 13 and 14 wait only for Google's approval or the owner's consent tool; every other step is done) |
| **Area** | Frontend |
| **Depends on** | Frontend Phases 2 and 3 done (player, SDK, ad slot placeholders). Backend Phase 5: public ad configuration, per-game ad switch, frequency rules. Outside: Google approval and the consent tool choice (see Blocked items). |
| **Last updated** | 2026-12-16 |

## Goal

At the end of this plan ads are a working system on the public site: named placements rendered by one
`AdSlot` component, provider adapters behind one interface, consent handled before any provider code loads,
and in-game ad breaks requested through the SDK. Everything is built and proven with the test provider and
internal promos. Real Google ads switch on by configuration once the outside approvals arrive.

## Read first

- [../ads-and-consent.md](../ads-and-consent.md) — all of it
- [../game-player.md](../game-player.md) (sections 9 and 10)
- [../security.md](../security.md) (sections 3 and 9)
- [../performance.md](../performance.md)
- [../../backend/api-design.md](../../backend/api-design.md)

## In scope / Out of scope

- **In:** `packages/ad-providers` (interface, registry, test, internal promo, AdSense display and H5 Games
  Ads adapters), the real `AdSlot`, slot placement on all page types, consent state and consent tool
  adapter, the in-game ad break flow in the player host, pre-game ads, child-directed handling, `/ads.txt`,
  CSP entries per enabled provider, failure handling.
- **Out:** ad management screens and reports (admin panel plan); storing provider credentials and pulling
  revenue reports (backend, and only after approval); Google Ad Manager and other networks (later, by
  adding an adapter).

## Steps

### Provider layer

- [x] **P5-FE-01 — Provider interface, registry and the test provider**
  - **Do:** Create `@zappyo/ad-providers`: the `AdProviderAdapter` interface, result types (`filled`,
    `unfilled`, `blocked`, `no_consent`, `error`, `timeout`), per-adapter config schemas, the registry, and
    the `test` provider that returns any outcome on demand for display, interstitial and rewarded.
  - **Where:** `packages/ad-providers/src/`.
  - **Depends on:** none.
  - **Done when:** a caller can fill a slot or run an ad break through the registry without knowing the
    provider.
  - **Tests:** unit — registry lookup; unknown provider is a handled result, not a throw; the test provider
    returns each outcome; an adapter that throws internally still resolves with `error`; the timeout
    resolves with `timeout`; invalid config is rejected by the schema.
  - **Built (2026-12-16):** `@zappyo/ad-providers` (`packages/ad-providers`): `AdProviderAdapter`, the request and result types and `allowsPersonalisedAds` (`types.ts`), `ConsentState` (`consent.ts`), `createAdProviderRegistry` with its time limits and the `onOutcome` callback (`registry.ts`), `withTimeout` (`timeout.ts`), `loadScriptOnce`, and `createTestAdProvider` with `TestProviderConfigSchema` and `setOutcomes` ([ads-and-consent.md](../ads-and-consent.md) section 4).
  - **Tests (2026-12-16, run):** `registry.test.ts`, `timeout.test.ts`, `providers/test.provider.test.ts` — registry lookup; an unknown provider and a format not served are `error` results; each display outcome and each rewarded outcome of the test provider; an adapter that throws or rejects resolves `error` and its box is cleared; a hang resolves `timeout` (display, break and load); invalid configuration rejected by the schema; outcome reports; a throwing outcome callback does not stop the ad. `pnpm turbo run lint typecheck test --filter=@zappyo/ad-providers` passes (91 tests in the package); coverage 98.5% of lines, 94.3% of branches.

- [x] **P5-FE-02 — Internal promo provider**
  - **Do:** Write the `internal_promo` adapter: renders an image banner with a link from campaign data,
    respects start and end dates, uses `next/image`-equivalent sizing, labels itself as an advertisement
    or promotion.
  - **Where:** `packages/ad-providers/src/providers/internal-promo.provider.ts`.
  - **Depends on:** P5-FE-01.
  - **Done when:** an admin-made promotional campaign shows in a placement with no third-party code.
  - **Tests:** unit — outside the date range gives `unfilled`; the link has safe `rel` values; missing
    image gives `unfilled`.
  - **Built (2026-12-16):** `createInternalPromoProvider` and `pickRunningCampaign` / `campaignLinkOf` (`campaigns.ts`): the running campaign of highest priority, an image link sized to the reserved box (`object-fit: contain`, `alt` set), internal paths in the same tab, `https` links in a new tab with `rel="sponsored noopener noreferrer"`; no script, no tracking, so it shows without consent. Drawing it in the page's slots is P5-FE-04.
  - **Tests (2026-12-16, run):** `providers/internal-promo.provider.test.ts`, `campaigns.test.ts` — outside the dates (ended, not started) gives `unfilled`; safe `rel` and target for an external link, none for an internal path; a missing, non-`https` or failing image gives `unfilled`; an unsafe link (`javascript:`, `//host`, `http:`) gives `unfilled`; the priority order and its tie-break.
  - **Changed (P5-PL-04, 2026-12-16):** `createInternalPromoProvider({ mediaOrigins })` also accepts an image on one of the site's own media origins whatever its scheme; the website passes the origin of `STORAGE_MEDIA_PUBLIC_BASE_URL` (`AdServicesProvider`'s `mediaOrigin`, from `getConfig()` in the root layout). The media host is plain `http://localhost:8080` in development and the end-to-end tests, so a campaign could never show there before. **Tests (run, passed):** `internal-promo.provider.test.ts` "uses a plain http image only from the site’s own media origin"; end to end, scenario 19 shows a campaign's banner from the media host.

### Slots

- [x] **P5-FE-03 — Ad configuration service and switch logic**
  - **Do:** Add the ads service (public configuration, cache tag `ads`). Write one pure function that
    decides whether a placement renders on a given page, device class and game, applying the switches in
    the documented order: emergency off, provider on, placement on, device and page rules, per-game ads,
    campaign dates, test mode.
  - **Where:** `apps/web/services/ads.service.ts`, `apps/web/features/ads/lib/`.
  - **Depends on:** backend public ad configuration.
  - **Done when:** every slot decision is made by this one function on the server.
  - **Tests:** unit — one test per switch; the order (first "off" wins); test mode forces the test
    provider.
  - **Plan change (P4-PL-05 review, 2026-12-16):** admin-set sizes (P5-BE-03, P5-AD-03) cannot follow the compile-time Tailwind classes of `AdSlotBox` (`boxClassName`). Draw them through CSS variables in the `style` attribute (the CSP allows `style-src-attr`) with breakpoint classes, and decide the device in CSS, not on the server. This amends FE-0024: write a decision record first.
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md) points 5 and 6):** the decision function takes the site configuration, the page type, the game (`isAdsEnabled`, `ageClassification`) and the time; sizes are CSS variables, devices are breakpoint classes.
  - **Built so far (2026-12-16):** the pure decision function `decideAdSlot` (`apps/web/features/ads/lib/ad-slot-decision.ts`): input the `PublicAdsConfig`, the page type, the game's `isAdsEnabled` and `ageClassification` (or `null`), the placement key, `now` and an optional site-wide child-directed flag; output nothing with a reason (`ads-off`, `provider-off`, `placement-off`, `page-type`, `no-device`, `game-ads-off`, `no-campaign`, `no-unit`) or the provider (`test` in test mode), unit id or campaign chosen at `now`, sizes, devices, `isChildDirected` and `isTestMode`. Test mode skips the provider and filler checks (the configuration lists every enabled placement then) but not the others. Unit-tested (`ad-slot-decision.test.ts`, run): one case per switch, the order (each switch reported only once every earlier one is on), test mode forcing `test`. **Still to do:** `services/ads.service.ts` (the public configuration with the `ads` tag) once the API serves it, and `AdSlot` deciding through this function (P5-FE-04), which retires the static `placements.ts`.
  - **Built (2026-12-16):** `services/ads.service.ts`: `getAdsConfig()` reads `GET /v1/ads/config` through `cachedRead` with `PublicAdsConfigSchema` and the `ads` tag; `lib/ads-config.ts` (`loadAdsConfig`, server only, React `cache`) reads it once per request and draws the site with ads off (`ADS_OFF_CONFIG`) when the API fails. `AdSlot` decides through `decideAdSlot` on the server; `placements.ts` and `AdSlotBox` are deleted. New reason `no-consent-tool`: a tracking provider's slot is off when consent is required and the tool is `NONE`. Checked in `apps/api`: a save of the `ads` or `consent` settings (the emergency switch included) refreshes the website's `settings` and `ads` tags (`tagsForSettingsChange`), and an ad change refreshes `ads` (`tagsForAdsChange`; a provider change also `settings`). No API change.
  - **Tests (2026-12-16, run):** `services/ads.service.test.ts` (the path, schema and `ads` tag; `getAdsTxt` text, `null` on 404), `lib/ads-config.test.ts` (off on failure), `ad-slot-decision.test.ts` (with `no-consent-tool`), all passed in `pnpm turbo run lint typecheck test`.

- [x] **P5-FE-04 — The real `AdSlot`**
  - **Do:** Replace the Phase 3 placeholder. Server part: decision, label and the reserved box per device
    class. Client part: lazy fill near the viewport through the adapter, consent check, clean collapse
    when unfilled, blocked, errored or timed out, its own error boundary, and one outcome callback for
    analytics.
  - **Where:** `apps/web/features/ads/components/`.
  - **Depends on:** P5-FE-01, P5-FE-03, P5-FE-06.
  - **Done when:** the slot follows every row of the contract in [../ads-and-consent.md](../ads-and-consent.md).
  - **Tests:** component — reserved size per device; nothing rendered when the decision is "off"; label
    present; collapse on each failure outcome; no request before consent. Playwright — layout shift stays
    under 0.1 with slots filled, unfilled and blocked.
  - **Plan change (P4-PL-05 review, 2026-12-16):** the slot (`AdSlot`, `AdSlotBox`, `AD_PLACEMENTS`) is built (P3-FE-14). The outcome callback has no receiver until the Phase 7 analytics client: it exists and sends nothing yet.
  - **Built (2026-12-16):** `AdSlot` (server: `decideAdSlot`, nothing when off) draws `AdSlotView` (client) in `AdErrorBoundary`: the label "Advertisement", the box with the sizes as CSS variables and the device classes (decision 0027 point 6), `data-ad-state` `waiting` → `filled`. Within 200px of the viewport it fills through the page's registry (`AdServicesProvider` in the root layout: `test`, `internal_promo`, `adsense_display`; each loaded once). Anything but `filled` removes label and box in one step. `adsense_display` waits for settled consent and is asked only when ads are allowed; `internal_promo` and `test` track nothing and are asked at once without personalisation. `WEB_SHOW_AD_PLACEHOLDERS` is removed from the config, `.env.example`, the Playwright server and the CI Lighthouse job (the demo seed turns test mode on instead, decision 0027 point 12). The outcome callback is `reportAdOutcome`, which sends nothing yet.
  - **Tests (2026-12-16, run):** component — `features/ads/components/ad-slot.test.tsx` (reserved size per device as CSS variables and classes, under the label; a desktop-only placement hidden on phones; nothing when off, on another page type or for a game with ads off; asked only near the window; collapse on `unfilled`, `blocked` and `error`; no AdSense script before the banner is answered, and a collapse without loading anything after a refusal; no space for a tracking provider without a consent tool; nothing outside the site's layout), `ad-services.test.ts`, `lib/ad-slot-style.test.ts`. Playwright — `tests/site-wide/ads.spec.ts` ("Site-wide Chromium", 10 tests, passed locally 2026-12-16): layout shift under 0.1 with slots filled (home, game page), unfilled and blocked (game page); `tests/home.spec.ts` "draws nothing for the ad section while its placement is off" (Desktop Chromium, passed).

- [x] **P5-FE-05 — Place the slots on every page type**
  - **Do:** Render placements by name on home (between sections), list pages (in-feed, only with more than
    six games), game page (below the player, side column; the side slot moves below the info panel on
    phones), blog list and post, with the spacing rules. Positions come from placement data where the
    admin can choose them.
  - **Where:** `apps/web/features/home/`, `features/catalog/`, `features/game/`, `features/blog/`.
  - **Depends on:** P5-FE-04.
  - **Done when:** every placement an admin enables appears in its position, and none sits within 24px of
    Play, action-bar or pagination controls.
  - **Tests:** Playwright — each seeded placement appears on its page on desktop and phone; disabling one
    removes it after revalidation; a geometry check asserts the minimum distance from the Play button and
    pagination; no slot inside the player stage.

### Consent
  - **Plan change (P4-PL-05 review, 2026-12-16):** the homepage (`AD_SLOT` sections), the list pages (from 7 games, `AD_SLOT_MIN_GAMES`) and the game page already place their slots; the homepage position comes from the homepage section order. What is left: the blog pages, reading the placements from the API, and the distance checks.
  - **Built (2026-12-16):** home (`home_leaderboard` and custom placements through the homepage's `AD_SLOT` sections; custom placements show on the home page only), category, tag, collection, search and the fixed lists (`category_infeed`), the game page (`game_below_player`, `game_sidebar`), the blog list and blog categories (`blog_list_infeed`, after the posts), a blog post (`blog_post_bottom`, after the tags). Each page reads the configuration with `loadAdsConfig()` in its `Promise.all`.
  - **Tests (2026-12-16, run):** `tests/site-wide/ads.spec.ts` ("Site-wide Chromium", 10 tests, passed locally 2026-12-16): the six placements in test mode on desktop, each labelled, filled and with its size, and on a phone (390 wide) with its phone size, the side slot below the game's information; the home slot between "Trending now" and "New this week"; at least 24px from the pagination, the action bar and the Play button; no slot inside the player stage; switching one placement off removes only that slot once the caches refresh.

- [ ] **P5-FE-06 — Consent state and the consent tool adapter**
  - **Do:** Define `ConsentState` (`adsAllowed`, `personalisedAdsAllowed`, `analyticsAllowed`) and a small
    consent adapter interface. Set Google Consent Mode defaults to denied before any other script. Build a
    stub adapter for development and tests, and the adapter for the chosen Google-certified tool. Add the
    "Cookie settings" footer action that reopens the tool. Read consent requirements from settings.
  - **Where:** `apps/web/features/consent/`.
  - **Depends on:** backend consent settings; the owner's choice of consent tool for the real adapter.
  - **Done when:** no ad or analytics request leaves the browser before the state allows it, and the
    visitor can change the choice at any time.
  - **Tests:** unit — tool signals map to `ConsentState`; tool failure maps to "not given". Playwright —
    with the stub set to refused, zero requests to provider hosts; accept, and requests start; "Cookie
    settings" reopens the tool; the site and a game work when the tool script is blocked.
  - **Built so far (2026-12-16):** the logic in `apps/web/features/consent/lib/`: Consent Mode signals read into `ConsentState` (missing or unknown values denied; a tool answer that is not an object is a failure) in `consent-signals.ts`; `effectiveConsent(settings, reading)` in `consent-rules.ts` (consent not required: everything; not answered, tool failed or tool `NONE`: nothing; refused: `NON_PERSONALISED` allows non-personalised ads, `NO_PROVIDER_ADS` none); the `ConsentToolAdapter` interface; the `STUB` adapter over the first-party cookie `zappyo_consent_stub` (`all`, `non_personalised`, `refused`; 180 days, `Path=/`, `SameSite=Lax`, `Secure` on https; not Google-certified); and `buildConsentModeDefaultScript()` (every storage type `denied`, `wait_for_update` 500 ms). `ConsentState` itself is in `@zappyo/ad-providers`. Unit-tested (`consent-signals.test.ts`, `consent-rules.test.ts`, `consent-mode.test.ts`, `stub-consent.test.ts`, run): signals map to `ConsentState`; tool failure maps to "not given"; the effect of each consent setting. **Still to do:** the stub banner and the "Cookie settings" control, the default snippet rendered first with the request's nonce, and the Playwright tests (refused: zero provider requests; accept: requests start; Cookie settings reopens; blocked tool script). The real tool stays Blocked.
  - **Built (2026-12-16):** `ConsentModeScript` first in `<head>` with the request's nonce (added to the lint rule's `dangerouslySetInnerHTML` files); `ConsentProvider` in the root layout (`useSyncExternalStore` over the stub cookie: `unknown` on the server, `settled` in the browser; any tool but `STUB` reads as failed; the Consent Mode update when settled); `StubConsentBanner` ("Cookies and ads (test banner)": Accept all, Non-personalised ads only, Refuse); "Cookie settings" (`CookieSettingsButton`) as the last cell of the footer, only when the tool is not `NONE`.
  - **Tests (2026-12-16, run):** `features/consent/components/consent-provider.test.tsx` (9 tests: the banner, each choice, Cookie settings reopening it, nothing for `NONE`, the Consent Mode script with the nonce). Playwright — `tests/site-wide/ads.spec.ts` ("Site-wide Chromium", 10 tests, passed locally 2026-12-16): with STUB and AdSense, no request for Google's script before an answer or after Refuse; Cookie settings reopens the banner; after Accept all the script is requested once with the publisher id and the slot fills (Google's script answered by the test). **Stays Blocked:** the certified tool's adapter, and "the site and a game work when the tool script is blocked" with it.

  - **Blocked (2026-12-16):** only the adapter for the Google-certified tool the owner chooses, and the "tool script blocked" test with it.
### Google providers
  - **Plan change (P4-PL-05 review, 2026-12-16):** the footer comes only from the admin menus (P4-FE-11), whose link types (`INTERNAL_PATH`, `CATEGORY`, `PAGE`, `COLLECTION`, `EXTERNAL`) cannot be an action, so "Cookie settings" needs either a fixed footer control in code or a new menu item type: decide first. The Consent Mode default script carries the request's nonce (`x-nonce`).
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md) points 7 and 9):** a fixed "Cookie settings" control after the footer links, drawn only when a consent tool is configured; the stub adapter now, the real tool when the owner chooses.

- [ ] **P5-FE-07 — AdSense display adapter**
  - **Do:** Write the `adsense_display` adapter: loads the script once with the publisher id from
    configuration, fills a unit in the reserved box, sets non-personalised and child-directed flags from
    consent and page data, detects unfilled and blocked, supports the provider's test flag.
  - **Where:** `packages/ad-providers/src/providers/adsense-display.provider.ts`.
  - **Depends on:** P5-FE-04, P5-FE-06.
  - **Done when:** in test mode a test ad renders inside the reserved box without layout shift. Live
    delivery is verified only after approval.
  - **Tests:** unit — config validation; flags from consent and child-directed state; the script is
    requested once however many slots exist; no load without consent. Playwright (script host mocked at
    the network level) — unfilled and blocked both collapse cleanly.
  - **Built so far (2026-12-16):** the adapter, `createAdsenseDisplayProvider` with `AdsenseDisplayConfigSchema`: the script once per page and only with consent, one `<ins class="adsbygoogle">` per slot with `data-ad-client`/`data-ad-slot`, `requestNonPersonalizedAds` from consent and the child-directed flag, `data-tag-for-age-treatment="1"` on child-directed pages, `data-adtest="on"` in test mode, `filled`/`unfilled` from `data-ad-status`, `blocked` when the script fails to load. Unit-tested (`providers/adsense-display.provider.test.ts`, run): config validation; flags from consent and child-directed state; the script requested once for three slots; no load and no queue without consent. **Still to do:** the Playwright test (script host mocked at the network level; unfilled and blocked collapse) once `AdSlot` uses the registry (P5-FE-04), and live verification after approval (Blocked).
  - **Tests (2026-12-16, run):** `tests/site-wide/ads.spec.ts` ("Site-wide Chromium", 10 tests, passed locally 2026-12-16): with Google's script blocked at the network level the slot collapses and the game plays; with the script hanging the slot keeps its space and the game plays; with the script answered (faked) the unit fills with `data-ad-slot`. **Still to do:** an `unfilled` answer from a mocked script in Playwright (the collapse on `unfilled` runs with the test provider), and live verification (Blocked).
  - **Tests (P5-PL-03/04, 2026-12-16, run, passed):** `ads.spec.ts`: Google's tag faked to answer `unfilled` gives the slot up with layout shift under 0.1 (the mocked `unfilled` above is done); scenario 23 (`tests/e2e/scenarios/23-…`): blocked, never answering and empty scripts on both game-page slots of a real build. **Still Blocked:** live verification after approval.

  - **Blocked (2026-12-16):** only live delivery, after AdSense approves the site.
- [x] **P5-FE-08 — In-game ad break flow**
  - **Do:** In the player host, handle `ad_request`: check capability, per-game ads, global switch,
    consent and the frequency limit; answer `unavailable` at once when any says no; otherwise send
    `host_pause`, show the ad overlay above the stage through the adapter's `showAdBreak`, then send
    `host_resume` and `ad_result`. Rewarded results are `rewarded: true` only from the provider callback.
    The overlay is keyboard-accessible and works in fullscreen.
  - **Where:** `packages/game-adapters/src/player/`, `apps/web/features/player/`, `apps/web/features/ads/`.
  - **Depends on:** P5-FE-01, P5-FE-03, P5-FE-06; Phase 2 messaging.
  - **Done when:** the SDK fixture game gets a paused–ad–resume cycle with the test provider, and always
    gets an answer.
  - **Tests:** unit — each "no" reason answers `unavailable` without pausing; the frequency limit; reward
    only on provider confirmation; a provider timeout still resumes the game. Playwright — SDK fixture
    requests an interstitial: pause, overlay, resume; with the test provider set to `error`, `blocked`
    and `timeout`, the game continues; rewarded success and rewarded skipped give the right result in the
    fixture; works in fullscreen.
  - **Built so far (2026-12-16):** the host side in `packages/game-adapters/src/ads/` (the package now depends on `@zappyo/ad-providers`): `decideInGameAd` (pure; checks in order: emergency switch, the game's `isAdsEnabled`, the SDK capability for mid-game ads, a provider (`test` in test mode), the format on offer, the moment's switch, consent for ads, and for interstitials the frequency limit); `createAdFrequencyLimit` (`interstitialMinSeconds`, `interstitialMaxPerSession`; one per visit; only shown interstitials count, rewarded ads are not limited); and `createAdBreakHost({ config, game, consent, showAdBreak, frequency?, isSiteChildDirected? })`, which decides, builds the provider request and maps the result to the game's answer (a reward only for a `shown` result the provider rewarded). The player controller takes it as the `adBreaks` callback (`useGamePlayer({ adBreaks })`) and replaces the blanket refusal of `ad_request`: no host, a game that is not `playing`, a break already running or a "no" answers `unavailable` at once without a pause; otherwise `host_pause` (`reason: 'ad'`), `view.adBreak` set while the break runs, then `host_resume` and `ad_result`, always once, also when the host rejects or the guard `AD_BREAK_GUARD_MS` (110 s, between the registry's 90 s and the SDK's 120 s) runs out. A hidden page gets no visibility pause or resume during a break, and the break's resume waits for a shown page. Unit-tested (`ads/*.test.ts`, `player/player-controller.ads.test.ts`, run; `src/ads/**` and the controller at 100 % lines and branches): each "no" reason answers `unavailable` without a pause; the frequency limit; the reward only on provider confirmation; a provider failure, a host that throws and the guard all still resume and answer. **Still to do:** the overlay above the stage in `apps/web` (drawn while `view.adBreak` is set; keyboard-accessible, in fullscreen; it gives the test provider its `container`), creating the host on the game page from the public ads configuration and the consent state, and the Playwright tests. With `h5_games_ads` the break must run inside the game document (decision 0027 point 8), so until that wiring (P5-FE-09, Blocked) only the test provider serves in-game ads.
  - **Built (2026-12-16):** the website side: `PlayerFrame`'s `ads` prop and `usePlayerAds` (the host with the consent at each request and `createShowAdBreak` over the page's registry); `AdBreakOverlay` (region "Advertisement", inside the game's box through `GamePlayerStage`'s new `overlay` prop, so in fullscreen too; it holds the box the `test` provider draws in, handed over by `createAdBreakContainer`, at most 2 s; it takes the focus when the focus was in the player, also when the stage moves the focus on a state change, through `data-player-overlay-focus`, and gives it back). `h5_games_ads` is not in the page's registry, so an in-game break with it answers `unavailable` until P5-FE-09.
  - **Tests (2026-12-16, run):** `features/player/lib/website-ad-breaks.test.ts`, `components/ad-break-overlay.test.tsx`, `player-frame.test.tsx`; `packages/game-adapters` `game-player.test.tsx` (the overlay inside the box, after the state screen; the marked overlay element takes the focus when the advert screen opens). **Still to do:** the Playwright tests with the SDK fixture (a mid-game interstitial: pause, overlay, resume; `error`, `blocked` and `timeout`; rewarded shown and skipped; fullscreen). The Canvas example asks for a break only at game over, so they need a fixture that asks on demand.
  - **Tests (Playwright, 2026-12-16, run, passed):** `tests/site-wide/ads.spec.ts` asks through the real SDK inside the Canvas SDK example's frame (`startGameAd` and `gameAdAnswer` in `tests/support/ad-fakes.ts`, recording the SDK's `pause` and `resume`): an interstitial shown, a rewarded ad watched (`rewarded: true`) and skipped (`false`), an interstitial with `error` and `blocked` (`unavailable`), each paused, the advert over the game, resumed and answered; in fullscreen the advert covers the game's box (taller than 800px); a provider that never answers ends at the registry's 90 s limit with `unavailable`, and the game resumes. `tests/e2e/scenarios/23-…`: the game asks at its own natural break (round over, play again): shown and resumed, the next break held back by the frequency limit, refused with every ad off, the game playing again each time. The SDK example needed no change: asking on demand goes through its SDK from the test, and the break at game over is its own.

- [ ] **P5-FE-09 — H5 Games Ads adapter**
  - **Do:** Write the `h5_games_ads` adapter implementing `showAdBreak` for interstitial and rewarded with
    Google's ad placement API, mapping its callbacks to our results. Confirm with the provider's policy
    whether the API may run in the host page for games on our game domain; if it must run inside the game
    document, move the integration into the SDK and write a decision record.
  - **Where:** `packages/ad-providers/src/providers/h5-games-ads.provider.ts`.
  - **Depends on:** P5-FE-08.
  - **Done when:** the adapter passes its tests against a mocked provider script. Live delivery is verified
    only after approval.
  - **Tests:** unit — callback mapping for shown, skipped, no fill and error; reward only on the reward
    callback; never throws.
  - **Plan change (P4-PL-05 review, 2026-12-16):** the game document's CSP allows scripts only from `'self'` (`apps/api/src/modules/game-builds/game-document-headers.ts`), its headers are stored with each build, and some games are cross-origin isolated. Decide in a record whether H5 Games Ads run in the host page or inside the game document before coding; inside means rewriting the stored headers.
  - **Decided (P5-PL-01, [decision 0027](../../decisions/0027-phase-5-advertising-rules.md) point 8):** Google wants the tag and the Ad Placement API calls inside the game's iframe. The adapter is written for the game document and tested against a mocked `adBreak`; wiring it into the SDK and the stored game CSP waits for H5 Games Ads approval, so this step stays `Blocked` after the adapter is built.
  - **Built so far (2026-12-16):** `createH5GamesAdsProvider` with `H5GamesAdsConfigSchema`, written for the document it is given (`document` and `placementApi` options; Google's queue snippet by default): `adConfig` on load (ready on `onReady`), `adBreak` with `preroll` / `next` / `reward`, `adBreakDone`'s `breakStatus` mapped to our outcomes, the reward only from `adViewed` after `beforeReward`, never a throw. Unit-tested against a mocked `adBreak` (`providers/h5-games-ads.provider.test.ts`, run): shown, skipped, no fill (each "not shown" status) and error; reward only on the reward callback; a throwing `adBreak` or game hook still ends the break; non-personalised on child-directed pages. **Stays Blocked:** wiring into the game document (the SDK loading the tag after the host allows a break, and Google's hosts in the stored game CSP) waits for H5 Games Ads approval (decision 0027 point 8).

  - **Blocked (2026-12-16):** the adapter is written and unit-tested; running it inside a game and live delivery wait for H5 Games Ads approval (decision 0027 point 8).
- [x] **P5-FE-10 — Pre-game ad**
  - **Do:** Optional pre-game ad after the visitor presses Play and before the game loads, only when an
    approved in-game provider is active, the game allows ads and the frequency limit allows it. Any
    failure starts loading immediately.
  - **Where:** `packages/game-adapters/src/player/`, `apps/web/features/player/`.
  - **Depends on:** P5-FE-08.
  - **Done when:** with the test provider, Play shows the ad and then loads; with ads off, Play loads at
    once.
  - **Tests:** unit — the decision function. Playwright — pre-game ad then `playing`; failure outcomes go
    straight to loading; no pre-game ad for a game with ads disabled.
  - **Built so far (2026-12-16):** the player machine's new state `advert` between `checking` and `loading` (`PRE_GAME_AD` in, `AD_FINISHED` out, its only way out; the load it starts is a `play` load with the full loading timer; new event `pre-game-ad`). When the checks pass the controller asks `adBreaks.decide(PRE_GAME_AD_REQUEST)` (an interstitial, moment `pre-game`: needs `preGameAdsEnabled`, no SDK capability, counts in the frequency limit); "no" or no host loads at once; otherwise the break runs and any result, a failure or the guard moves on to loading. Leaving the page during the ad loads nothing. The stage shows `ADVERT_COPY` ("Advertisement" / "Your game starts after this short ad.") with no frame. Unit-tested (`player-machine.test.ts` with the new arrows, `in-game-ad-decision.test.ts`, `player-controller.ads.test.ts`, `game-player.test.tsx`, run). **Still to do:** the page wiring and the Playwright tests, with P5-FE-08's overlay.
  - **Built (2026-12-16):** the game page passes the configuration and the game's ad rules to `GamePagePlayer`, so Play runs the pre-game advert in the overlay when `preGameAdsEnabled` and an in-game provider (`test` in test mode) allow it.
  - **Tests (2026-12-16, run):** `tests/site-wide/ads.spec.ts` ("Site-wide Chromium", 10 tests, passed locally 2026-12-16): Play shows the advert (region "Advertisement" with "Test interstitial ad", focused), then the game is ready and the advert gone; an advert answering `error`, `blocked` or `unfilled` goes straight to the game; a game with ads off gets no slot and no advert (the game is ready long before a 20-second advert could end); with the emergency switch Play goes straight to the game.

### Compliance and safety
  - **Plan change (P4-PL-05 review, 2026-12-16):** a new player state changes `packages/game-adapters/src/player/player-machine.ts` and its tests: list them in the step.

- [x] **P5-FE-11 — Child-directed content handling**
  - **Do:** When a game (or the site) is marked child-directed, tag ad requests accordingly and force
    non-personalised ads whatever the consent state; show no provider ad when the provider cannot comply.
  - **Where:** `apps/web/features/ads/lib/`, adapters.
  - **Depends on:** P5-FE-07; backend game classification field.
  - **Done when:** pages of child-directed games never send a personalised ad request.
  - **Tests:** unit — the flag reaches the adapter request for display and in-game ads; consent "all
    allowed" does not override it.
  - **Built so far (2026-12-16):** display: `decideAdSlot` sets `isChildDirected` (game `CHILD_DIRECTED` or the site flag) and `displaySlotRequestOf` passes it as `childDirected`; in-game: `createAdBreakHost` sets `childDirected` the same way. `allowsPersonalisedAds` in `@zappyo/ad-providers` is false whenever `childDirected` is set, so every adapter asks for non-personalised ads (AdSense: `requestNonPersonalizedAds = 1` and `data-tag-for-age-treatment="1"`; H5 Games Ads: non-personalised; Google's child tag for the Ad Placement API is not yet confirmed). Unit-tested, run: `display-slot-request.test.ts` (with full consent the AdSense request is still non-personalised and tagged) and `ad-break-host.test.ts` (with full consent a child-directed game's request carries `childDirected: true`). **Still to do:** "show no provider ad when the provider cannot comply" needs a per-provider answer once the H5 child tag is confirmed; the step is ticked with the pages wired (P5-FE-04).
  - **Done (2026-12-16):** the pages are wired: the game page passes the game's `ageClassification` to `AdSlot` and to the in-game host, so the tests above now cover the requests the website sends. The H5 Games Ads child tag goes with P5-FE-09 (Blocked); no other provider serves in-game ads.

- [x] **P5-FE-12 — `ads.txt`**
  - **Do:** Serve `/ads.txt` as plain text from the admin-managed value, cached with the `ads` tag.
  - **Where:** `apps/web/app/ads.txt/route.ts`.
  - **Depends on:** backend ads settings.
  - **Done when:** the file shows the saved text and updates after an admin edit.
  - **Tests:** Playwright — content type is text; content matches; updates after revalidation; empty value
    gives a 404.
  - **Plan change (P4-PL-05 review, 2026-12-16):** `app/ads.txt/route.ts` goes beside `robots.txt/route.ts`; slugs cannot contain a dot, so no reserved slug is needed. In maintenance the proxy answers it with the `503` page (FE-0028).
  - **Built (2026-12-16):** `app/ads.txt/route.ts` (dynamic): `getAdsTxt()` (`GET /v1/ads/ads-txt`, `ads` tag) as `text/plain; charset=utf-8`, `404` with `no-store` while nothing is saved, `503` when the API fails (`crawlerFileUnavailable`).
  - **Tests (2026-12-16, run):** `app/ads.txt/route.test.ts` (3 tests); `tests/site-wide/ads.spec.ts` ("Site-wide Chromium", 10 tests, passed locally 2026-12-16): `404` while empty, then after a save and the cache refresh the text with the plain-text content type.

- [ ] **P5-FE-13 — Content Security Policy for providers**
  - **Do:** Extend the CSP builder so each enabled provider and the consent tool add their own fixed list
    of hosts to `script-src`, `frame-src`, `img-src` and `connect-src`. Disabled providers add nothing.
  - **Where:** `apps/web` CSP builder, each adapter's host list.
  - **Depends on:** P5-FE-07, P5-FE-09, P5-FE-06.
  - **Done when:** enabling a provider in the admin panel is enough for its ads to load under the CSP, and
    no host is present for a disabled provider.
  - **Tests:** unit — the header for each combination of enabled providers. Playwright — no CSP violations
    with the test provider and internal promos on.
  - **Plan change (P4-PL-05 review, 2026-12-16):** the policy is built by `buildContentSecurityPolicy` (`apps/web/lib/security-headers.ts`), which has no provider sources and a `connect-src` of `'self'`, and is still report-only. The proxy needs a settings source for the enabled providers, read through `/v1/settings` like trusted domains (open in maintenance), so a provider switch reaches the policy within that source's lifetime (300 s by default), not through cache tags. The "no violations" test reads the report-only reports.
  - **Built (2026-12-16):** `adCspSources` in `@zappyo/ad-providers` (`PROVIDER_CSP_SOURCES`, `CONSENT_TOOL_CSP_SOURCES`; only `adsense_display` has hosts); `buildContentSecurityPolicy` takes `adSources` for `script-src`, `frame-src`, `img-src` and `connect-src`; the proxy reads trusted domains and `adSources` from `GET /v1/settings` through one source (`createCspSettingsSource`, `fetchCspSettings`).
  - **Tests (2026-12-16, run):** `packages/ad-providers` `csp-sources.test.ts` (3 tests: each combination, nothing for a disabled provider), `lib/security-headers.test.ts`, `lib/external-frame-sources.test.ts`, `services/trusted-domains.service.test.ts`, `proxy.test.ts` (the ad hosts only while AdSense is on); `tests/site-wide/ads.spec.ts` ("Site-wide Chromium", 10 tests, passed locally 2026-12-16): no CSP violation on the six placements with the test provider. **Still to do:** the no-violation run with an internal promo campaign, and the AdSense host list checked against live reports (with P5-FE-07, Blocked).
  - **Tests (P5-PL-04, 2026-12-16, run, passed):** scenario 19 shows an internal promotion's banner from the media host on a game page with no CSP refusal (`securitypolicyviolation` recorded from the first script). **Still to do:** the AdSense host list checked against live reports (with P5-FE-07, Blocked).

  - **Blocked (2026-12-16):** only the AdSense host list checked against live CSP reports, with P5-FE-07.
- [ ] **P5-FE-14 — Emergency off and failure drill**
  - **Do:** Verify the emergency switch end to end and run the full failure matrix.
  - **Where:** `apps/web/tests/ads/`.
  - **Depends on:** all steps above.
  - **Done when:** one admin action removes every ad, and no failure of any ad part stops a game.
  - **Tests:** Playwright — emergency off: no slot, no provider request, `requestAd` answers
    `unavailable`; provider script blocked at the network level (ad blocker): pages render, slots
    collapse, the game plays; provider script hangs: timeout, collapse, game plays; consent tool blocked:
    game plays.
  - **Plan change (P4-PL-05 review, 2026-12-16):** the emergency test changes every page: put it in `apps/web/tests/site-wide/` ("Site-wide Chromium"), not `tests/ads/`.
  - **Tests so far (2026-12-16, run):** `tests/site-wide/ads.spec.ts` ("Site-wide Chromium", 10 tests, passed locally 2026-12-16): the emergency drill (test mode with every placement and the pre-game advert on; one save of `adsEnabled: false` and the cache refresh; the API answers `isEnabled: false`; no slot and no "Advertisement" on home, `/games`, the game page, the blog list and a post; Play goes straight to the game); Google's script blocked (slot collapses, page and game work) and hanging (slot waits, game plays). Every test stops any request to a Google ad host that the test does not answer itself and fails if one is made. **Still to do:** a mid-game `requestAd` answering `unavailable` with ads off (needs the SDK fixture of P5-FE-08); a hanging provider reaching the registry's timeout and collapsing (10 s); the consent tool blocked (needs the real tool, Blocked).
  - **Tests (P5-PL-03/04, 2026-12-16, run, passed):** `ads.spec.ts`: with ads off, a mid-game `requestAd` answers `unavailable` at once, with no pause and no advert; the hanging script reaches the 10 s limit and the slot is given up (emptied while seen, FE-0029) while the game stays ready. Scenario 19: the emergency switch from the admin panel's overview removes every ad from the website. Scenario 23: Google's script blocked, never answering or empty on a real build, the game plays whole rounds; with every ad off the game's own break goes straight on. **Blocked:** "consent tool blocked: the game plays" needs the real consent tool (P5-FE-06).

  - **Blocked (2026-12-16):** only "consent tool blocked: the game plays", with the real tool (P5-FE-06). Every other case of the drill passes, in CI too (run 49839448574: scenarios 19 and 23).
## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Adapter contracts and result mapping, switch order, frequency limit, consent mapping, child-directed flags, CSP builder | Vitest |
| Component | `AdSlot` sizes, label, collapse, nothing when off | Vitest + Testing Library |
| End-to-end | Slots on every page type, zero layout shift, consent refused and accepted, in-game ad break with every outcome, pre-game ad, emergency off, ad blocker and hang simulations | Playwright with the test provider |
| Manual checks | After approval: real ads render on the live site; Google's policy checklist for placement; ad review on a phone for accidental-click risk | — |

## Definition of done

- [x] All steps ticked, or marked `Blocked` with the reason below.
- [x] All tests listed above pass in CI.
- [x] Lint and type-check pass.
- [x] The spec scenario "advertising failure does not interrupt gameplay" passes.
- [x] Nothing in the UI shows revenue or performance numbers that did not come from a provider report.
- [x] kyp docs updated (see below).

## Docs to update when this plan is finished

- [../ads-and-consent.md](../ads-and-consent.md) — final interface, placements, the in-game ad decision.
- [../security.md](../security.md) — provider hosts in the CSP.
- [../game-player.md](../game-player.md) — ad messages as built.
- [../performance.md](../performance.md) — measured effect of ads on the page.
- [README.md](./README.md) and the root roadmap — status, including what stays blocked.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P5-FE-06 (real consent tool adapter only) | The owner's choice of a Google-certified consent tool and its account (open question 6). The stub adapter covers everything else. | 2026-12-04 |
| P5-FE-07 (live verification only) | Google AdSense approval of the live site, publisher id and unit ids | 2026-12-04 |
| P5-FE-09 (live verification only) | Google H5 Games Ads approval | 2026-12-04 |
| P5-FE-13 (the AdSense host list against live reports only) | AdSense approval of the live site (with P5-FE-07) | 2026-12-16 |
| P5-FE-14 (the consent tool blocked only) | The owner's choice of a Google-certified consent tool (P5-FE-06); everything else in the drill passes | 2026-12-16 |

The code for these steps is written and tested against the test provider and mocked scripts. The steps are
ticked only after live verification; until then they stay `Blocked` and the phase can still move on.

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-16 | Notes from the Phase 4 review (P4-PL-05) on P5-FE-03 to 06, 09, 10, 12, 13 and 14: sizes through CSS variables (amends FE-0024), what of the slots exists, the Cookie settings control, the game document CSP, and where the emergency test runs. |
| 2026-12-16 | Reviewed at phase start (P5-PL-01): decisions from decision 0027 on P5-FE-03, 06 and 09 (the decision function's inputs, Cookie settings, H5 Games Ads inside the game frame). |
| 2026-12-16 | P5-FE-01 and P5-FE-02 done: `@zappyo/ad-providers` with the interface, registry, test and internal promo providers. The AdSense (P5-FE-07) and H5 Games Ads (P5-FE-09) adapters built and unit-tested; their Playwright and live checks remain. |
| 2026-12-16 | P5-FE-03 and P5-FE-06 logic built and unit-tested: `decideAdSlot` and the consent state, rules, `STUB` adapter and Consent Mode defaults in `apps/web/features/consent`. `services/games.service.test.ts` expects the public game's new `isAdsEnabled` (P5-BE-01). |
| 2026-12-16 | P5-FE-08, P5-FE-10 and P5-FE-11 host logic built and unit-tested in `packages/game-adapters` (`decideInGameAd`, `createAdFrequencyLimit`, `createAdBreakHost`, the controller's `adBreaks` callback and `adBreak` view field, the machine's `advert` state). The overlay, page wiring and Playwright tests remain. |
| 2026-12-16 | Website wiring: P5-FE-03, 04, 05, 10, 11 and 12 done (the ads service, the real `AdSlot` in every page type, the pre-game advert, `/ads.txt`); P5-FE-06, 07, 08, 13 and 14 built with their notes on what is left; `WEB_SHOW_AD_PLACEHOLDERS` removed. New `tests/site-wide/ads.spec.ts`. The Playwright website server now starts with an empty data cache. |
| 2026-12-16 | P5-FE-08 done (its Playwright tests and the game's own break in scenario 23). P5-FE-02 `mediaOrigins`; P5-FE-07, 13 and 14 notes from P5-PL-03 and 04 (mocked `unfilled`, no CSP refusal with an internal promotion, mid-game `unavailable` while ads are off, the time limit); P5-FE-14's consent-tool case listed as Blocked. A failed slot keeps its room while seen (FE-0029). |
| 2026-12-16 | Phase review (P5-PL-05): P5-FE-06, 07, 09, 13 and 14 marked Blocked with what each waits for; status Blocked. |
| 2026-12-16 | The website's tests pass in CI (run 49849612543, "Browser tests (website, Chromium)"), the site-wide ads tests included: they now publish 25 list games of their own, as a fresh database has none and a list draws its slot from 7 games and its page links past 24. |
| 2026-12-16 | The owner confirmed FE-0029 (a slot whose ad failed keeps its room while seen). |
