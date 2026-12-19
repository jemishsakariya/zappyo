# Ads and Consent

How ads appear on the public website, how provider code is kept behind adapters, and how consent is handled.
Advertising is a core business feature, so it is built as a system, not as script tags pasted into pages.

> **Status:** built in Phase 5 ([plans/phase-5-advertising.md](./plans/phase-5-advertising.md)), except
> what waits for Google (section 10). Phase 5's open choices are settled in
> [decision 0027](../decisions/0027-phase-5-advertising-rules.md) (P5-PL-01).
>
> **Built (2026-12-16):** `packages/ad-providers` with the interface, the registry, the four adapters and
> each provider's CSP hosts (section 4); the website reads `GET /v1/ads/config` (cache tag `ads`) and draws
> the real `AdSlot` in the six system placements and the homepage's `AD_SLOT` sections (section 3); the
> `STUB` consent banner, the "Cookie settings" control and the Consent Mode defaults (section 6); the
> in-game ad overlay and the pre-game advert on the game page (section 5); `/ads.txt` (section 9). The
> Phase 3 placeholders and their flag `WEB_SHOW_AD_PLACEHOLDERS` are gone: while ads are off, a page draws
> no slot at all. Development and the CI Lighthouse job use admin test mode instead (section 3,
> "Development").
>
> **Outside dependency:** real ads need Google's approval of the site for AdSense and for H5 Games Ads.
> Until then, everything is built and tested with the test provider. Never mark real ad delivery as done
> before approval. The consent tool is **Cookiebot** (the owner's choice, 2026-12-19), built in P8-FE-13
> (section 6, [FE-0036](./decisions/FE-0036-cookiebot-consent-adapter.md)); Zappyo launches without ads.

Code: `packages/ad-providers` (provider adapters), `apps/web/features/ads` and `apps/web/features/consent`.
Configuration and reporting are backend and admin work: see
[../backend/api-design.md](../backend/api-design.md) and [../adminpanel/README.md](../adminpanel/README.md).

---

## 1. Rules that never bend

1. **Ads never block the game.** If an ad fails, is blocked, has no fill or has no consent, the page and
   the game work exactly the same.
2. **No accidental clicks.** No ad sits on top of, or right next to, game controls or navigation controls.
   No ad moves after it appears.
3. **Every ad is labelled** "ADVERTISEMENT" and looks different from a game card.
4. **No layout shift.** Every slot reserves its size before anything loads.
5. **We never ask people to click ads**, never generate fake impressions or clicks, and never refresh ads
   just to count more.
6. **Interstitial and rewarded ads come only from an approved in-game ad integration.** We never fake them
   with ordinary display units.
7. **No arbitrary third-party script.** Provider code is loaded only by a reviewed adapter with validated
   configuration. No CMS field can inject a script.
8. **Provider policies come first.** When a rule here and a provider's policy differ, follow the stricter.

## 2. Named placements

A **placement** is a named spot on a page. Pages render placements by name; they know nothing about
providers.

Placements are rows in the database managed by admins. The six below are the system placements, seeded
off and never deleted (only disabled); the first four come from the prototype. Names are snake_case.
Admins may add more placements for the homepage, drawn through its `AD_SLOT` sections. Each placement
lists the page types it shows on (`AD_PAGE_TYPES` in `@zappyo/validation`: `home`, `category`, `tag`,
`collection`, `games_list`, `search`, `game`, `blog_list`, `blog_post`), its devices (`DESKTOP`, `PHONE`)
and what fills it (`adsense_display` through its linked unit, or `internal_promo` through the running
campaign of highest priority).

| Placement | Page | Position | Desktop size | Phone size |
|---|---|---|---|---|
| `home_leaderboard` | Home | Between "Trending now" and "New this week" | 728×90 | 320×100 |
| `category_infeed` | List pages | Under the game grid, only when more than six games are listed | 970×90 | 300×250 |
| `game_below_player` | Game page | Under the player frame | 728×90 | 320×100 |
| `game_sidebar` | Game page | Top of the right column | 300×250 | Moves below the game info; 300×250 |
| `blog_list_infeed` | Blog list | Under the post list | 728×90 | 320×100 |
| `blog_post_bottom` | Blog post | Under the post's text | 728×90 | 320×100 |

`GET /v1/ads/config` answers once for the whole site (no page, device or game query; [decision 0027](../decisions/0027-phase-5-advertising-rules.md) point 5).
Per-game rules come from the public game (`isAdsEnabled`, `ageClassification`). What it returns for each
placement (public, cached with the `ads` tag):

| Field | Meaning |
|---|---|
| `name` | The placement name |
| `enabled` | On or off |
| `filledBy` | Which provider fills it (`adsense_display` or `internal_promo`); test mode uses `test` instead |
| `unit` | The public AdSense unit id, or `null` |
| `campaigns` | For `internal_promo`: the campaigns that have not ended, with image, link, dates and priority. The website applies the dates when it draws the page. |
| `sizes` | Reserved size for `DESKTOP` and `PHONE` |
| `devices` | Which device classes show it |
| `pageTypes` | The page types it shows on |

Secrets and reporting credentials never reach the browser.

## 3. The `AdSlot` component

Every display ad on the site goes through one component.

```tsx
const adsConfig = await loadAdsConfig(); // apps/web/lib/ads-config.ts: once per request, off when the API fails
<AdSlot config={adsConfig} placement="game_below_player" pageType="game" game={adGame} />
```

### Contract

| Behaviour | Rule |
|---|---|
| **Reserved size** | The slot renders a box with the placement's size for the current device class before any script runs. The sizes come from the configuration as CSS variables in the slot's `style` attribute, and a device the placement does not target hides it with breakpoint classes ([FE-0024](./decisions/FE-0024-ad-slot-placeholders-and-reserved-sizes.md), amended by [decision 0027](../decisions/0027-phase-5-advertising-rules.md) point 6), so the HTML is the same on every device and CLS stays at zero. |
| **Label** | "Advertisement" above the box, in the `label-mono-xs` style (upper case) from [ui-ux-design-system.md](./ui-ux-design-system.md). |
| **Lazy** | The provider is asked for an ad only when the slot is within 200px of the viewport (`NEAR_VIEWPORT_MARGIN`); further down the slot waits, reserved. |
| **Consent** | A provider that tracks (`adsense_display`) waits until the consent state is settled and is asked only when it allows ads (section 6). `internal_promo` and `test` track nothing and are asked at once with `UNTRACKED_CONSENT` (ads allowed, never personalised). When consent is required and the consent tool is `NONE`, a tracking provider's slot is off on the server (`no-consent-tool`): its ad could never show, so no space is kept. |
| **Disabled** | If the placement is off, ads are globally off, the page rule excludes it, or the game has ads disabled, the slot renders **nothing at all** — no box, no label, no reserved space. This is decided on the server. |
| **Unfilled or blocked** | If the provider returns no ad, the request fails, or an ad blocker stops it, the slot is given up without moving the page ([FE-0029](./decisions/FE-0029-a-failed-ad-slot-keeps-its-room-while-seen.md)): off the screen it closes at once, label and box in one step; on the screen it is emptied (no label, no content, its room kept, `data-ad-state="emptied"`) and closes as soon as it is off the screen. It never shows a broken frame and never shows a "please disable your ad blocker" message. |
| **No overlap** | The slot never overlays other content and nothing overlays it. |
| **Isolation** | A failure inside the slot is caught by its own error boundary. |
| **Development** | No placeholder any more: turn on admin test mode and the placements (the demo seed does both), and every slot is filled by the `test` provider's labelled box. |
| **Test mode** | When admin test mode is on, uses the test provider and marks requests as test. The browser tests set the test provider's answers through the first-party cookie `zappyo_test_ads` (JSON of `TestProviderConfig` fields), read only in test mode (`readTestAdOutcomes`). |

### As built (P5-FE-04, P5-FE-05)

- `AdSlot` (`features/ads/components/ad-slot.tsx`) is a server component: `decideAdSlot` decides, and an
  "off" draws nothing. An "on" draws `AdSlotView` (client) inside its own error boundary
  (`AdErrorBoundary`, which draws nothing on an error).
- `AdSlotView` draws the wrapper with `data-ad-placement`, `data-ad-provider` and `data-ad-state`
  (`waiting`, then `filled`), the sizes as the CSS variables `--ad-w`, `--ad-h`, `--ad-w-phone`, `--ad-h-phone`
  in `style`, the device classes, the label and the box (`data-testid="ad-box"`). Near the viewport it
  calls `fillSlot` (load the provider once through the page's registry, then `fillDisplay` with the box's
  size). Any outcome but `filled` clears the box; the slot closes (label and box in one step) at once when
  it is off the screen, or is `emptied` (label hidden, room kept) until an `IntersectionObserver` sees it
  leave the screen (FE-0029).
  Outside an `AdServicesProvider` it draws nothing.
- `AdServicesProvider` (in the root layout, with the configuration's `providers` and `testMode`, and the
  media host's origin for `internal_promo`) makes one
  registry per page with the `test`, `internal_promo` and `adsense_display` adapters; `load` runs once per
  provider and is tried again after a `no_consent`. Outcomes go to `reportAdOutcome`, which sends a display
  slot's outcome as `ad_slot_rendered` (`placementKey`, `filled`; P7-FE-04) and nothing for ad breaks or in
  test mode. `h5_games_ads` is not in the page's registry: it runs inside the game
  document (section 5).
- Where they are: home (`home_leaderboard` and any custom placement, through the homepage's `AD_SLOT`
  sections, `pageType="home"`); category, tag, collection, search and the fixed lists (`category_infeed`
  under the grid, from seven games); the game page (`game_below_player` under the action bar,
  `game_sidebar` at the top of the side column, below the game's information on a phone); the blog list and
  blog categories (`blog_list_infeed` after the posts, when there are posts); a blog post
  (`blog_post_bottom` after the tags, before the author box). Custom placements show on the home page only.
- The configuration is read once per request by `loadAdsConfig()` (`lib/ads-config.ts`, server only, React
  `cache`); when the API fails the site is drawn with ads off (`ADS_OFF_CONFIG`) and a server warning.

### Where slots may go

- Between sections, under the player frame, in the side column. Never inside the player stage.
- At least the spacing of a section gap (40px) between an ad and game tiles on the homepage.
- Never directly above or below the Play button, the action bar buttons or pagination, with less than 24px.
  24px is the minimum the tests assert (section 12): it is the spacing WCAG 2.2 asks between small targets
  (2.5.8 Target Size), and it keeps a slightly missed tap on a control from landing on the ad, which
  Google's policies forbid as encouraging accidental clicks. The layout gives more (a section gap of 40px
  or the player's own margin); 24px is the floor, not the aim.
- On phones, never a fixed or floating ad that covers content or controls.

## 4. Provider adapters

`packages/ad-providers` hides each provider behind one interface, in the same way game adapters hide game
engines. Adding a provider means adding one adapter and registering it. Pages, `AdSlot` and game code do
not change.

### The interface (as built, P5-FE-01)

`packages/ad-providers/src/types.ts`:

```ts
/** One ad provider behind the common interface. Every method resolves; none throws. */
interface AdProviderAdapter {
  readonly name: AdProviderName;            // an AD_PROVIDER_KEYS value or 'test'
  readonly formats: readonly AdFormat[];    // 'DISPLAY' | 'INTERSTITIAL' | 'REWARDED' (@zappyo/validation)
  /** Checks the public config with the adapter's Zod schema; loads its script once, only with consent. */
  load(config: unknown, consent: ConsentState): Promise<AdLoadResult>;   // loaded | blocked | no_consent | error | timeout
  fillDisplay(target: HTMLElement, slot: DisplaySlotRequest): Promise<DisplayFillResult>;
  showAdBreak?(request: AdBreakRequest): Promise<AdBreakResult>;
  clear(target: HTMLElement): void;
}
```

- `DisplaySlotRequest`: `placementKey`, the reserved `width` and `height` on this device, `unitId`,
  `campaigns`, `now`, `consent`, `childDirected`, `testMode`. The consent and child-directed flag travel with
  every request, so a change applies to the next request.
- `AdBreakRequest`: `format` (`INTERSTITIAL` or `REWARDED`), `moment` (`pre-game` or `mid-game`),
  `gameSlug`, `consent`, `childDirected`, `testMode`, and an optional `container` where a host-drawn break
  (the `test` provider) draws itself.
- `DisplayFillResult.outcome`: `filled`, `unfilled`, `blocked`, `no_consent`, `error`, `timeout`.
  `AdBreakResult`: `outcome` (`shown`, `skipped`, or one of the failures) and `rewarded`, true only when the
  provider's own reward callback fired. Both carry an optional `detail` for the logs.
- `allowsPersonalisedAds(request)` is the one rule every adapter applies: personalised only when consent
  allows it **and** the page is not child-directed (section 8).
- `ConsentState` lives here too (`consent.ts`), so adapters and the website share one type.

The registry (`createAdProviderRegistry({ adapters, onOutcome, … })` in `registry.ts`) is how callers reach
a provider by name: `load`, `fillDisplay`, `showAdBreak`, `clear`. It turns an unknown provider or a format
the provider does not serve into an `error` result, an adapter that throws or rejects into `error`
(`adapter-threw`), and a hang into `timeout` (`DISPLAY_TIMEOUT_MS` 10 s, `AD_BREAK_TIMEOUT_MS` 90 s,
`LOAD_TIMEOUT_MS` 10 s, through `withTimeout` in `timeout.ts`); a display slot that timed out is cleared, so a
late ad never appears in a collapsed box. It never passes on a reward for a break that was not `shown`, and
reports every fill and break once through `onOutcome` (`AdOutcomeReport`: provider, format, placement or
moment, outcome, rewarded, detail, duration, test mode); an `onOutcome` that throws does not stop the ad.

Rules for every adapter:

- It **never throws** to its caller. Every outcome is a result value: `filled`, `unfilled`, `blocked`,
  `no_consent`, `error`, `timeout`.
- It has its own timeout. A provider that hangs counts as `timeout` (the registry's time limit).
- It validates its configuration with a Zod schema before doing anything (`TestProviderConfigSchema`,
  `AdsenseDisplayConfigSchema`, `H5GamesAdsConfigSchema`; `internal_promo` takes `{}`).
- It reports each outcome through one callback so analytics can record requests, fills and failures. These
  are **our** numbers; revenue numbers come only from provider reports.

### The adapters as built

- **`test`** (`createTestAdProvider`): answers what it is told, per format (`display`, `interstitial`,
  `rewarded`) and after `delayMs` (300 ms by default, at most 30 s), through its configuration (`load`) or
  `setOutcomes`. `timeout` makes it hang so the registry's limit answers. A filled slot is a dashed box
  labelled "Test ad · placement · size"; a break draws "Test interstitial ad" / "Test rewarded ad" in the
  host's container. A rewarded break told `shown` fires its reward callback; nothing else rewards. Without
  consent for ads it answers `no_consent`, as a real provider must. No network request, no third-party code.
- **`internal_promo`** (`createInternalPromoProvider`): the running campaign of highest priority at the
  slot's `now` (`pickRunningCampaign`: started, not ended; ties go to the newest start, then the id). An
  image link sized to the box with `object-fit: contain`, `alt` from the campaign. A path on our site
  (one `/`) stays in this tab; an `https://` link opens a new tab with `rel="sponsored noopener noreferrer"`;
  anything else, a missing or non-`https` image, or an image that fails to load is `unfilled`. The one
  exception to `https`: an image on one of the site's own media origins given at creation
  (`mediaOrigins`; the website passes the origin of `STORAGE_MEDIA_PUBLIC_BASE_URL`, already in its CSP
  `img-src`), because the media host is plain `http://localhost:8080` in development and the end-to-end
  tests. It loads no script and tracks nothing, so it shows without consent.
- **`adsense_display`** (`createAdsenseDisplayProvider`): adds
  `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=<publisher id>` once per page
  (`loadScriptOnce`), only with consent for ads; a script that fails to load is `blocked`. Each slot is an
  `<ins class="adsbygoogle">` sized to the box with `data-ad-client` and `data-ad-slot`, then `push({})`.
  `requestNonPersonalizedAds` is `1` whenever `allowsPersonalisedAds` is false; a child-directed page also
  tags the unit with `data-tag-for-age-treatment="1"` (Google's AdSense help, "Tag a site or ad request for
  age restricted treatment", read 2026-12-16: it replaces the deprecated child-directed tag). Test mode adds
  `data-adtest="on"`. Google's `data-ad-status` (`filled`, `unfilled`) gives the result.
- **`h5_games_ads`** (`createH5GamesAdsProvider`): `showAdBreak` over the Ad Placement API of the document it
  is given (`adBreak`, `adConfig`; Google's queue snippet by default). `load` adds the same tag (with
  `data-adbreak-test="on"` in test mode and `data-ad-channel`) and waits for `adConfig`'s `onReady`. Break
  types: `preroll` before the game loads, `next` for a mid-game interstitial, `reward` for rewarded.
  `adBreakDone`'s `breakStatus` gives the outcome: `viewed` shown, `dismissed` skipped, `timeout` and `error`
  themselves, `notReady`, `noAdPreloaded`, `frequencyCapped`, `ignored`, `invalid`, `other` unfilled, an
  unknown status error. The reward comes only from `adViewed` after `beforeReward` (whose `showAdFn` is called
  at once: the game asked for the rewarded ad at the player's request). `beforeAd`/`afterAd` call the
  game's mute-and-pause hooks. Child-directed and refused personalisation set `requestNonPersonalizedAds`;
  Google's child tag for this API is confirmed on approval.

### The adapters at a glance

All four are built (P5-FE-02, 07, 09); the two Google ones are tested against mocked Google scripts and wait
for Google's approval before they serve live ads (section 10).

| Adapter | Formats | Notes |
|---|---|---|
| `adsense_display` | display | Google AdSense display units. Live ads need site approval. |
| `h5_games_ads` | interstitial, rewarded | Google H5 Games Ads (Ad Placement API). Live ads need separate approval; its wiring inside the game document waits for it (section 5). |
| `internal_promo` | display | Our own promotional banners and direct sponsorships (campaign kinds `PROMO` and `SPONSOR`): an image, a link (`https://` or a path on our site) and campaign dates from the API. Needs no outside approval, so it works from day one. |
| `test` | display, interstitial, rewarded | Deterministic fake ads for test mode, development and automated tests. Can be told to return any outcome. Code only: it is not a provider row; test mode uses it in place of every provider. |
| `google_ad_manager` and other networks | — | Not built at launch. The interface is designed so they can be added. |

## 5. Display ads and in-game ads

| | Display ads | In-game ads |
|---|---|---|
| Formats | Banner, sidebar, in-feed, responsive | Interstitial (pre-game, mid-game), rewarded |
| Where | In `AdSlot`s around the content | As a host overlay above the paused game |
| Who asks | The page | The game, through the SDK (`requestAd`), or the player before the first load (pre-game) |
| Provider | `adsense_display`, `internal_promo` | `h5_games_ads` (or another approved in-game provider) |
| Needs | The placement to be enabled | The game's `ADS_INTERSTITIAL` / `ADS_REWARDED` capability, per-game ads on, and an approved provider |

### How an in-game ad break works

1. The game reaches a natural break (level end, game over) and calls `GameSDK.requestAd("interstitial")`.
2. The host checks: capability, per-game ads on, global ads on, consent, and the **frequency limit** set by
   admins (for example at most one interstitial every N minutes).
3. If anything says no, the host answers `ad_result` with `unavailable` at once. The game continues.
4. Otherwise the host sends `host_pause` to the game, shows the ad through the provider adapter in an
   overlay above the stage, and waits.
5. When the ad ends, is skipped, fails or times out, the host sends `host_resume` and `ad_result`.

On the website (P5-FE-08, P5-FE-10): `PlayerFrame` takes `ads` (the configuration and the game's ad rules)
and makes the host with `usePlayerAds` (`createAdBreakHost` with the consent at each request and
`createShowAdBreak`, which runs the page registry's `showAdBreak` for the provider). While
`player.view.adBreak` is set the stage draws `AdBreakOverlay` through `GamePlayerStage`'s `overlay` prop:
a region "Advertisement" inside the game's box (so it is in fullscreen too), with the box the `test`
provider draws in (`createAdBreakContainer` hands it over, waiting at most 2 s,
`AD_BREAK_CONTAINER_WAIT_MS`). The overlay takes the focus when the focus was in the player (the stage gives
it the focus when its state changes, through `data-player-overlay-focus`) and gives it back when it ends.
6. For rewarded ads, `rewarded: true` is sent **only** when the provider's own callback confirms the reward.
   The host never grants a reward on its own.

Rules:

- A pre-game ad may run after the visitor presses Play and before the game loads, only when an approved
  provider is active. If it is unavailable, loading starts immediately.
- A mid-game ad runs only when the game asks for it at a natural break. The host never interrupts gameplay
  on a timer.
- The overlay belongs to the host page, not to the game iframe. It has no game controls under it that
  could be clicked by mistake when it closes: the game stays paused until the visitor is back.
- Games that do not use the SDK get no in-game ads.
- **Where Google's in-game API runs** ([decision 0027](../decisions/0027-phase-5-advertising-rules.md) point 8): Google's guidance is that when a game is
  in an iframe, the H5 Games Ads tag and every Ad Placement API call (`adConfig`, `adBreak`) are made
  inside that iframe. So the host keeps every decision, the pause and the answer above, but the
  `h5_games_ads` adapter runs inside the game document: after the host allows a break, the SDK in the game
  runs it there. That wiring, and adding Google's hosts to the game document's stored CSP, is done after
  H5 Games Ads approval, when it can be tested against the live API; until then the adapter's callback
  mapping (`adBreakDone` is always called; `beforeAd`/`afterAd` only when an ad shows; the reward only from
  `adViewed`) is tested against a mocked `adBreak`. The `test` provider's overlay is drawn by the host.

### As built (host side, P5-FE-08, P5-FE-10, P5-FE-11)

In `packages/game-adapters/src/ads/` (the package depends on `@zappyo/ad-providers`):

- `decideInGameAd(request, { config, game, consent, frequency })`, pure, for a request
  `{ format: 'INTERSTITIAL' | 'REWARDED', moment: 'pre-game' | 'mid-game' }`. The first "no" wins, in this
  order: `ads-off` (emergency switch), `game-ads-off` (the game's `isAdsEnabled`), `no-capability`
  (mid-game only: `ADS_INTERSTITIAL` / `ADS_REWARDED`), `no-provider` (`inGame.provider`; test mode uses
  `test`), `format-not-offered` (`inGame.formats`), `moment-off` (`preGameAdsEnabled` with an interstitial
  only, or `midGameAdsEnabled`), `no-consent` (`ConsentState.adsAllowed`), then for interstitials
  `too-soon` / `session-limit`. A "yes" names the provider.
- `createAdFrequencyLimit({ minSeconds, maxPerSession })`: one per visit, so the pre-game and mid-game
  interstitials count together. Only a **shown** interstitial counts; rewarded ads, which the player chose,
  are not limited.
- `createAdBreakHost({ config, game, consent, showAdBreak, frequency?, isSiteChildDirected? })`: `decide`
  (changes nothing) and `run` (decides again, calls `showAdBreak(provider, request)` with the consent at
  that moment, `childDirected` for a `CHILD_DIRECTED` game or a child-directed site, and `testMode`;
  maps the result to the game's answer; never rejects). The website passes the registry's
  `showAdBreak`, adding the overlay's `container` (`createShowAdBreak` in
  `apps/web/features/player/lib/website-ad-breaks.ts`).
- The player controller runs it (game-player.md section 10, "Ad messages"): mid-game refusals answer at
  once without a pause; an allowed break pauses, runs under a 110-second guard, resumes and answers once.
  The pre-game ad is the player state `advert` (game-player.md section 3): any outcome goes on to loading.
- Until the in-game wiring of `h5_games_ads` (point above, Blocked on approval) only the `test` provider
  serves in-game ads, in test mode.

## 6. Consent

Google requires a **Google-certified consent tool (CMP)** for visitors in the EU, the UK and Switzerland.
The owner chose **Cookiebot** (2026-12-19, [decision 0038](../decisions/0038-owner-launch-answers.md)
point 7); the code treats it as one more adapter. Analytics and Sentry wait for it too, so it runs with ads
switched off as well as on: the consent settings are their own `consent` group, which the public ad
configuration carries unchanged while every ad is off, and the public settings name the tool for the policy
whatever the ad switch says.

### Flow

1. The page loads with **no ad or analytics scripts**. Consent defaults to "denied" for regions that need
   consent (Google Consent Mode defaults are set before anything else).
2. The consent tool loads. It decides by region whether to show its banner.
3. The visitor chooses. The tool exposes the result in the standard format (IAB TCF string and Consent
   Mode signals).
4. `features/consent` turns that into one small `ConsentState` object: `adsAllowed`,
   `personalisedAdsAllowed`, `analyticsAllowed`.
5. `AdSlot`, the ad adapters and the analytics client read `ConsentState`. They load only what it allows.
6. The footer control "Cookie settings" reopens the tool at any time. It is fixed in code after the admin's
   footer links (menu items are links, not actions) and drawn only when a consent tool is configured
   ([decision 0027](../decisions/0027-phase-5-advertising-rules.md) point 7).

### As built (P5-FE-06)

`apps/web/features/consent`: `readConsentSignals` reads a tool's Consent Mode signals (`ad_storage`,
`ad_user_data`, `ad_personalization`, `analytics_storage`; a missing or unknown value is `denied`, an answer
that is not an object is a failed tool). `consentStateFromSignals`: ads need `ad_storage`, personalised ads
also `ad_user_data` and `ad_personalization`, analytics `analytics_storage`. `effectiveConsent(settings,
reading)` applies the admin's settings as the table below says: not required gives everything; not yet
answered, a failed tool or tool `NONE` gives nothing; a refusal gives non-personalised ads with
`NON_PERSONALISED` and none with `NO_PROVIDER_ADS`. The `STUB` tool (`createStubConsentAdapter`) keeps the
choice `all`, `non_personalised` or `refused` in the first-party cookie `zappyo_consent_stub`; it is for
development and tests and is not Google-certified. `buildConsentModeDefaultScript()` is the inline snippet
that sets every storage type `denied` (`wait_for_update` 500 ms) before any other script.

On the page (`features/consent/components/`):

- `ConsentModeScript` is the first element of `<head>`, with the request's nonce (one of the files the lint
  rule allows `dangerouslySetInnerHTML` in, security.md section 4).
- `ConsentProvider` (root layout, with the configuration's `consent` settings) reads the tool through
  `useSyncExternalStore`: on the server and before hydration the status is `unknown`, in the browser
  `settled`. The `STUB` and `COOKIEBOT` tools answer (each adapter's `read` gives the same object until the
  answer changes); `NONE` reads as failed (nothing allowed). Once settled it sends the Consent Mode update
  (`gtag('consent', 'update', …)`) when `gtag` exists.
- `StubConsentBanner` (region "Cookies and ads (test banner)": Accept all, Non-personalised ads only,
  Refuse) shows while the `STUB` tool has no answer and when "Cookie settings" reopens it. A choice applies
  to the slots that have not asked yet; the page does not reload.
- `CookieSettingsButton` ("Cookie settings") is the last cell of the footer grid (`SiteFooter`'s `action`),
  drawn only when the tool is not `NONE`.

### Cookiebot, as built (P8-FE-13, [FE-0036](./decisions/FE-0036-cookiebot-consent-adapter.md))

- `CookiebotScript` (root layout, right after `ConsentModeScript`, only with tool `COOKIEBOT` and a valid
  Domain Group ID): `<script id="Cookiebot" src="https://consent.cookiebot.com/uc.js" data-cbid="…"
  data-blockingmode="none" data-consentmode="disabled" nonce="…" async>`. No automatic blocking (our code
  waits for consent itself) and no Consent Mode from Cookiebot (the `ConsentProvider` sends the updates);
  Cookiebot puts the tag's nonce on what it adds.
- `createCookiebotConsentAdapter` (`lib/cookiebot.ts`) reads `window.Cookiebot` when the page subscribes and
  after `CookiebotOnConsentReady`, `CookiebotOnLoad`, `CookiebotOnAccept` and `CookiebotOnDecline`: no object
  or `hasResponse` false is `pending`; another shape is a failed tool. Cookiebot's `statistics` gives
  `analytics_storage`; `marketing` gives `ad_storage`, `ad_user_data` and `ad_personalization`;
  `preferences` is not used. "Cookie settings" calls `Cookiebot.renew()`. Cookiebot draws its own banner;
  the stub banner never shows with it.
- A withdrawal (fewer categories, or none) reaches the provider through the same events: Google Analytics
  stops counting and Sentry's browser SDK stops (FE-0032).
- The policy names Cookiebot's hosts only while it is chosen ([security.md](./security.md) section 3).
- Tested by `features/consent/lib/cookiebot.test.ts`, `components/consent-provider.test.tsx` and
  `tests/site-wide/cookiebot.spec.ts` (a fake `uc.js`: no test reaches Cookiebot).

### Rules

| Case | Behaviour |
|---|---|
| Consent needed and not yet given | No ad requests, no analytics cookies. Slots stay reserved for a short time, then collapse. Internal promos (no tracking) may still show. |
| Consent refused | Non-personalised ads only if the provider and the law allow them in that region; otherwise no provider ads. Internal promos may show. |
| Consent given | Ads load normally. |
| Region where consent is not required | Ads load; the "Cookie settings" link still works. |
| The consent tool fails to load | Treated as "not given". The site and games work. |
| Consent changes during a visit | New state applies to the next ad request. |

- Consent requirements are configurable by admins ("configure consent requirements"): the `consent`
  settings group holds whether consent is required, the tool (`NONE` until the owner chooses one) and its
  public id, and what happens without consent (`NON_PERSONALISED` or `NO_PROVIDER_ADS`).
- First-party platform analytics that use no cookies and no personal identifiers are described in
  [../backend/analytics.md](../backend/analytics.md); they need no consent (decision 0030 section 3): the
  browser keeps only a random per-tab id in memory, none under Do Not Track or Global Privacy Control.
- **Optional Google Analytics, as built (P7-FE-06, [FE-0031](./decisions/FE-0031-analytics-client-page-markers-and-public-ids.md)):**
  `GoogleAnalytics` (in `AnalyticsRoot`, root layout) adds the Google tag
  (`https://www.googletagmanager.com/gtag/js?id=…`) only when the public `googleAnalyticsMeasurementId` is a
  real id **and** the visitor's settled consent has `analyticsAllowed`; before that the page asks Google for
  nothing. It uses the page's `gtag` (Consent Mode defaults already queued), configures the id with
  `send_page_view: false` and sends a `page_view` itself on every navigation, with the address without its
  query string. A refusal later in the visit stops new page views; the tag already loaded follows Consent
  Mode's `analytics_storage: denied`. The Google hosts are in the CSP only while an id is set
  ([security.md](./security.md) section 3).

## 7. Switches

Checked in this order. The first "off" wins.

| Switch | Scope | Set by | Effect |
|---|---|---|---|
| Emergency global off | The whole site | Admin (one click) | No provider script is loaded, every slot renders nothing, every `requestAd` answers `unavailable`. Takes effect as soon as the `ads` cache tag is refreshed. |
| Provider enabled | One provider | Admin | That provider's placements render nothing. |
| Placement enabled | One placement | Admin | That slot renders nothing. |
| Device and page rules | One placement | Admin | The slot renders only where the rules allow. |
| Per-game ads | One game | Admin | No slots on that game's page and no in-game ads. |
| Campaign dates | Internal promos | Admin | Shown only between start and end date. |
| Test mode | The whole site | Admin | Uses the test provider or the provider's test flag. Never real ads. |

As built (P5-FE-03): `decideAdSlot` in `apps/web/features/ads/lib/ad-slot-decision.ts` checks these in this
order for one placement and answers the first "off" with its reason, or the provider (`test` in test mode),
the unit or the campaign running at `now`, the sizes, the devices and whether the page is child-directed. The
configuration lists only enabled placements, so a missing one is "placement off"; an AdSense placement
without a unit is off too. Test mode skips the provider and filler checks (every enabled placement is drawn
by the `test` provider) but obeys the emergency switch, the page and device rules and the per-game switch.

The emergency switch is a save of the `ads` settings group, so the API refreshes the website's `ads` and
`settings` tags (`tagsForSettingsChange`); an ad change refreshes `ads` (and `settings` for a provider,
whose hosts the CSP reads). The next request reads `isEnabled: false`: no slot, no provider script, no
pre-game advert, and the in-game host answers `unavailable`. The Playwright drill (P5-FE-14) checks every
page type after one save.

## 8. Child-directed content

- A game can be marked as directed at children (content or age classification in the game settings).
- On pages of such games, ad requests are tagged as child-directed and **personalised ads are off**,
  whatever the consent state.
- If the provider cannot serve compliant ads for that page, no provider ad is shown there.
- If the whole site is ever declared child-directed, that is a site setting with the same effect everywhere.
- The exact tags and limits follow the provider's current policy; they live inside the adapter, with a
  link to the policy in a comment.

## 9. `ads.txt`

`/ads.txt` is served by the website from text managed in the admin panel (cache tag `ads`). It must be
reachable on the root of the canonical domain.

As built (P5-FE-12): `app/ads.txt/route.ts` reads `GET /v1/ads/ads-txt` (`getAdsTxt`): the saved text as
`text/plain; charset=utf-8`, `404` (not cached) while nothing is saved, `503` when the API fails. In
maintenance the proxy answers it with the maintenance `503` (FE-0028).

## 10. What waits for outside approval

| Item | Waiting for | Until then |
|---|---|---|
| Real AdSense display ads | Google AdSense approval of the live site, publisher id, unit ids | Built against the `test` and `internal_promo` adapters. Marked **Blocked** in the plan. |
| Real interstitial and rewarded ads | Google H5 Games Ads approval | The full flow is built and tested with the `test` adapter. Marked **Blocked**. |
| Consent banner | The owner's Cookiebot account and its Domain Group ID, entered in the admin panel | Built (P8-FE-13); tests use a fake `uc.js`, and the stub banner stays for development. |
| Revenue numbers anywhere in the UI | Provider reporting access | Not shown. We never display made-up revenue. |

## 11. Testing

- Unit: adapter config validation, result mapping, frequency limit logic, the order of switches.
- Component: `AdSlot` reserves the right size per device; renders nothing when disabled; when unfilled,
  is emptied while on the screen and closes once off it (FE-0029).
- Playwright: the page has zero layout shift with ads on; with the `test` adapter forced to `blocked`,
  `error` and `timeout`, the game still loads and plays (the spec's "advertising failure does not interrupt
  gameplay"); with consent refused, no provider request is made.
- As built: `apps/web/tests/site-wide/ads.spec.ts` ("Site-wide Chromium") against the real API. Google's
  script is answered by the test (`page.route`), and any other request bound for a Google ad host is
  stopped and fails the test: no test reaches Google. The fakes of Google's script, the guard and the
  helpers that ask for an ad from inside the game's frame are shared in `apps/web/tests/support/ad-fakes.ts`
  (`@web-tests/ad-fakes` in the end-to-end tests).
- End to end (P5-PL-04): scenario 19 (`tests/e2e/scenarios/19-admin-runs-an-ad-campaign.spec.ts`) drives
  the admin panel's own screens: our promotions turned on, "Below the player" set to game pages on
  tablets and computers, a banner uploaded and a campaign run on it; the website shows it, labelled, on a
  game page on a computer only; the game's Advertising tab removes it from that game; the emergency switch
  removes every ad. Scenario 23 (`23-a-broken-ad-provider-never-breaks-the-site.spec.ts`) plays a real
  build of the Canvas SDK example with Google's script blocked, never answering or empty; checks that no
  ad script loads before consent where it is required; and lets the game ask for an interstitial at its
  natural break (shown, held back by the frequency limit, refused with every ad off), the game going on
  each time. Both run in "Site-wide Chromium" and put every ad setting back after each test.

Details: [testing.md](./testing.md).

## 12. Policy checklist (P5-PL-03)

Every placement on every page type, checked against the rules of section 1 and section 3 on a computer
(1440 wide) and a phone (390 wide). "Test" names the check that runs; everything here ran and passed on
2026-12-16. The website's six placements are the only places an ad can be: `home_leaderboard` and custom
homepage placements (home), `category_infeed` (category, tag, collection, search and the fixed lists),
`game_below_player` and `game_sidebar` (game page), `blog_list_infeed` and `blog_post_bottom` (blog).

| Check | Home | Listing | Game | Blog (list and post) | Test |
|---|---|---|---|---|---|
| Labelled "Advertisement" | Yes, both sizes | Yes, both sizes | Yes, both sizes | Yes, both sizes | The label is part of every slot (`AdSlotView`, `ad-slot.test.tsx`); `ads.spec.ts` "test mode draws the six system placements" fills every placement on both sizes; scenario 19 reads the label over an internal promotion. |
| Not next to controls or Play (at least 24px from the ad's box) | No controls beside it: it sits between two homepage sections | ≥ 24px from the pagination, both sizes | ≥ 24px from Play, Restart and Play fullscreen, both sizes | No controls beside it: after the post list, or after the tags and before the author box | `ads.spec.ts` "no ad sits within 24px of Play, the action bar or the page links, on a computer or a phone". |
| No overlap with the game | — | — | No slot inside the player stage, both sizes; the in-game advert covers the game's own box only during a break, with the game paused | — | `ads.spec.ts` (slots inside the stage: 0; the mid-game advert's bounds equal the game's, also in fullscreen). |
| Reserved size, no layout shift | Yes | Yes | Yes | Yes | `ads.spec.ts` checks each placement's box size on both sizes; layout shift ≤ 0.1 on home, `/games`, a game page, `/blog` and a post on both sizes with ads 2.5 s late; and on a game page and a post, also at a phone's own height (390 × 844), when the provider never answers and the slot is given up at 10 s (emptied while seen, FE-0029). An unfilled slot in view: layout shift 0. |
| Interstitials only at breaks, with a frequency limit | No interstitials | No interstitials | Only when the game asks at a break (`requestAd`) or before the game loads (pre-game, off by default); `interstitialMinSeconds` and `interstitialMaxPerSession` per visit | No interstitials | `ad-frequency.test.ts`, `in-game-ad-decision.test.ts`; scenario 23 (an interstitial at the game's natural break, the next break held back by the limit). Display slots never show interstitials (section 1, rule 6). |
| Child-directed games get no personalised ads | Only with the site-wide flag | Only with the site-wide flag | A `CHILD_DIRECTED` game's page and its in-game ads are non-personalised whatever the consent | Only with the site-wide flag | `ad-slot-decision.test.ts`, `display-slot-request.test.ts` (AdSense `requestNonPersonalizedAds` and the age-treatment tag), `ad-break-host.test.ts`, `h5-games-ads.provider.test.ts`. |
| Nothing asks people to click | Yes | Yes | Yes | Yes | Reviewed: the site adds only the label; an internal promotion is the campaign's image and description; a slot that cannot fill is given up and never asks to turn off an ad blocker (section 3). |
