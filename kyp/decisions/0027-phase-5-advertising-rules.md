# 0027 — Phase 5 rules for ad providers, placements, the public ad configuration and in-game ads

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | Team (P5-PL-01, the review of the Phase 5 plans against the code of Phases 1–4) |
| **Affects** | The four Phase 5 plans; [frontend/ads-and-consent.md](../frontend/ads-and-consent.md), [backend/database-design.md](../backend/database-design.md) section 9, [backend/api-design.md](../backend/api-design.md) (advertisements), [FE-0024](../frontend/decisions/FE-0024-ad-slot-placeholders-and-reserved-sizes.md), [adminpanel/screens.md](../adminpanel/screens.md) |

## Context

The Phase 5 plans were written before Phases 1–4 were built. The review found choices made in two places,
or not made at all:

- The provider keys differ: database-design.md lists `adsense`, `h5-games-ads`, `ad-manager`, `direct`,
  `internal`; the website plan and ads-and-consent.md use `adsense_display`, `h5_games_ads`,
  `internal_promo`, `test`; the admin plan shows an Ad Manager card that no plan builds.
- The public configuration was planned as `GET /v1/ads/config?pageType=&device=&gameSlug=`. The server
  cannot know the device, and the website's pages are cached by address, so the HTML must be the same on
  every device (FE-0024). A per-game answer would also need refreshing on every game change.
- The website's slot sizes are compile-time Tailwind classes; admins are to set sizes.
- The footer is built only from the admin menus, whose items are links, so "Cookie settings" has no home.
- Google's guidance for H5 Games Ads says that when a game is in an iframe, the ad tag and every call to
  the Ad Placement API are made **inside that iframe** ("if you add a game as an iFrame into a larger page,
  the tag and all of the calls to the API should be made from within that iframe"; the Ad Placement API
  and "Structure of an HTML5 game" pages on developers.google.com, read through search results on
  2026-12-16, as this environment cannot open developers.google.com). The plans assumed the host page.
  Our game document allows scripts from `'self'` only, and its headers are stored with each build.
- The campaign target was "https or an internal page" in the admin plan and `https` only in the backend plan.
- The admin plan adds a per-game child-directed flag and a per-game frequency override; the game already has
  `ageClassification` (`CHILD_DIRECTED`), and no backend step stores an override.

## Decision

1. **One list of provider keys**, `AD_PROVIDER_KEYS` in `@zappyo/validation`:
   `internal_promo` (our house promotions **and** direct sponsor campaigns: both are an image, a link and
   dates), `adsense_display` and `h5_games_ads`. They are the seeded `ad_providers` rows, all off. `test` is
   not a row: it exists only in code and is what **test mode** uses in place of every provider. Google Ad
   Manager and other networks are left out until an adapter is built for them.
2. **Ad formats** are `DISPLAY`, `INTERSTITIAL` and `REWARDED`. `adsense_display` serves `DISPLAY` only,
   `h5_games_ads` serves `INTERSTITIAL` and `REWARDED`, `internal_promo` serves `DISPLAY` through campaigns.
   A pre-game ad is an `INTERSTITIAL` shown before the game loads; whether pre-game and mid-game breaks are
   allowed are two switches in the `ads` settings group.
3. **Placements** are rows with a `key`, the page types they may show on, the devices (`DESKTOP`, `PHONE`),
   a reserved width and height for each device, `is_enabled`, and **what fills them**: a provider key
   (`adsense_display` through its linked unit, or `internal_promo` through the running campaign of highest
   priority). The website's six keys are system rows, seeded and never deleted (only disabled):
   `home_leaderboard`, `category_infeed`, `game_below_player`, `game_sidebar`, `blog_list_infeed`,
   `blog_post_bottom`. Admins may add more placements for the homepage only, which the homepage draws
   through an `AD_SLOT` section; an `AD_SLOT` key with no placement draws nothing (as today).
4. **Page types** are one shared list, `AD_PAGE_TYPES` in `@zappyo/validation`: `home`, `category`, `tag`,
   `collection`, `games_list` (the fixed lists such as New and Popular), `search`, `game`, `blog_list`,
   `blog_post`. Each system placement has the page types it can appear on; an admin narrows them.
5. **One public configuration for the whole site**, `GET /v1/ads/config` with no query: the global switches
   (emergency off, test mode), the enabled providers with their public ids, every enabled placement with
   its page types, devices, sizes and filler (an AdSense unit id, or the campaigns that have not ended, with
   their start and end), the in-game formats on offer, the frequency limits and the consent settings.
   Cached by the API in Redis and by the website under the `ads` tag. Per-game rules come from the game
   itself: the public game answer gains `isAdsEnabled` (it already has `ageClassification`), so a game
   change refreshes `game:{slug}` as it does today and the ads configuration does not depend on games. The
   website's one decision function combines them on the server. Campaign dates are applied by the website
   when it draws the page, so a cached configuration never shows a campaign outside its dates.
6. **Sizes and devices are CSS** (amends FE-0024). The server draws the slot with its two sizes as CSS
   variables in the `style` attribute (`--ad-w`, `--ad-h`, `--ad-w-phone`, `--ad-h-phone`; the CSP allows
   style attributes) and hides it on a device the placement does not target with the `tablet` breakpoint
   classes. The page HTML stays the same for every device.
7. **"Cookie settings" is a fixed footer control in code**, after the admin's footer links. It opens the
   consent tool; with no tool configured it is not drawn.
8. **In-game ads: the host decides, the provider runs where its policy says.** The host page owns every
   decision (capability, per-game switch, emergency switch, consent, frequency), the pause and resume, and
   the answer to the game; with the `test` provider the ad overlay is drawn by the host above the paused
   game. Because Google wants the H5 tag and calls inside the game's iframe, the `h5_games_ads` adapter is
   written to run inside the game document; wiring it there (the SDK loading Google's tag after the host
   allows a break, and the game document's stored CSP allowing Google's hosts) is done after H5 Games Ads
   approval, with the live API to test against. Until then P5-FE-09 is `Blocked` and its adapter's callback
   mapping is tested against a mocked `adBreak`.
9. **Consent:** a stub consent adapter (used in development and tests) and Google Consent Mode defaults of
   "denied" are built now; the real Google-certified tool is the owner's choice and stays `Blocked`. The
   `consent` settings group holds whether consent is required, the tool (`NONE` until one is chosen) and
   its public id, and what happens without consent (`NON_PERSONALISED` or `NO_PROVIDER_ADS`). Internal
   promotions track nothing and show without consent.
10. **Campaign targets** are an `https://` URL or a path on our own site (starting with one `/`).
11. **No per-game child-directed flag and no per-game frequency override.** Child-directed is the game's
    `ageClassification`; the frequency limits are global. The game's Advertising tab holds the per-game ads
    switch and links to the ad capability switches on the Game configuration tab.
12. **Placeholders and the CI layout-shift gate:** `WEB_SHOW_AD_PLACEHOLDERS` goes in P5-FE-04. The demo
    seed (`pnpm db:seed:demo`) turns test mode on and enables the six system placements, so CI's Lighthouse
    gate measures real slots filled by the `test` provider.

## Why

- One key list in the shared package is the only way the database, API, panel and website agree.
- A direct sponsorship and a house promotion are the same thing to serve; two providers would double the
  screens for no difference.
- A configuration without device or game query keeps one cached answer, lets the website stay
  device-agnostic (FE-0024) and keeps game changes from touching the ads cache.
- Following Google's own guidance for iframes is a condition of the account; building the in-frame wiring
  before approval would mean writing it blind against an API we cannot call.

## Other options

| Option | Why not |
|---|---|
| Keep `device` in the public configuration | The page HTML is cached by address; a device-specific answer would show phone slots to desktops. |
| Run H5 Games Ads in the host page over the game | Against Google's iframe guidance; risks the account. |
| A "Cookie settings" menu item type | A link type that is an action would need new admin fields, a new API rule and checks in every menu; one fixed control does the job. |
| Separate `direct` and `internal` providers | Same data and the same drawing; only the label in the panel differs, which the campaign's kind gives. |

## Consequences

- P5-BE-01 seeds three providers and six placements; database-design.md section 9 is updated there.
- P5-BE-07 builds the configuration without query; P5-BE-09 adds `isAdsEnabled` to the public game.
- P5-FE-03 and P5-FE-04 replace the static `AD_PLACEMENTS` sizes with the configuration's sizes.
- P5-FE-09 stays `Blocked` after its adapter is written; ads-and-consent.md section 5 says why.
- P5-AD-02 shows three provider cards; P5-AD-07 has no child-directed flag or frequency override.

## When to revisit

When H5 Games Ads approves the site (wire the adapter into the game document), when the owner picks a
consent tool, or when a second display network is added.
