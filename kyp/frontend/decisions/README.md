# Frontend Decisions

Decisions that affect only the public website and the frontend packages (`apps/web`, `packages/ui`,
`packages/game-adapters`, `packages/game-sdk`, `packages/ad-providers`, `packages/upload-client`).

- **Rules, status values and the template** are in the root
  [../../decisions/README.md](../../decisions/README.md). Use that template exactly.
- File names: `FE-NNNN-short-title.md`. Numbers go up by one and are never reused.
- A decision that affects more than the frontend belongs in the root `kyp/decisions/` folder instead.

## Index

| # | Decision | Status |
|---|---|---|
| [FE-0001](./FE-0001-prototype-is-the-visual-source-of-truth.md) | The owner's prototype is the visual source of truth | Accepted |
| [FE-0002](./FE-0002-design-tokens-as-css-variables.md) | Design tokens are CSS variables exposed through the Tailwind v4 theme | Accepted |
| [FE-0003](./FE-0003-server-components-by-default.md) | Server components by default, with small client islands | Accepted |
| [FE-0004](./FE-0004-game-loads-on-play-in-a-sandboxed-iframe.md) | A game loads only on Play, inside a sandboxed iframe on the game domain | Accepted |
| [FE-0005](./FE-0005-anonymous-favorites-in-local-storage.md) | Anonymous favorites and recently played live in localStorage, with optional account sync | Accepted |
| [FE-0006](./FE-0006-url-state-instead-of-a-global-store.md) | URL state first; no global state library | Accepted |
| [FE-0007](./FE-0007-real-page-urls-for-pagination.md) | Lists are paginated with real page URLs; infinite scroll is only an enhancement | Accepted |
| [FE-0008](./FE-0008-brand-colours-from-the-logo.md) | The theme colours come from the Zappyo logo: purple, yellow, orange | Accepted |
| [FE-0009](./FE-0009-alternative-accents-re-tuned-for-contrast.md) | The alternative accents are re-tuned so every text pair passes WCAG AA | Accepted |
| [FE-0010](./FE-0010-danger-colour-for-errors.md) | A `--danger` token for errors | Accepted |
| [FE-0011](./FE-0011-text-links-are-always-underlined.md) | Links inside text are always underlined | Accepted |
| [FE-0012](./FE-0012-dynamic-pages-over-a-tagged-data-cache.md) | Pages render per request; API data is kept in the tagged Next.js data cache | Accepted |
| [FE-0013](./FE-0013-real-404-before-streaming.md) | A page decides "not found" before it streams; no route-level `loading.tsx` where a page can 404 | Accepted |
| [FE-0014](./FE-0014-danger-button-for-destructive-confirms.md) | A `danger` button look for the confirm of a destructive action | Accepted |
| [FE-0015](./FE-0015-sdk-messages-on-zod-mini.md) | The SDK's message schemas use `zod/mini`, bundled into the SDK; `game-sdk` imports none of our packages | Accepted |
| [FE-0016](./FE-0016-external-frame-hosts-from-public-settings.md) | The website frames trusted external sites, read from the public settings every five minutes | Accepted |
| [FE-0017](./FE-0017-player-controller-hook-and-stage.md) | The GamePlayer is a controller without React, a hook and a stage; a hidden page pauses the game | Accepted |
| [FE-0018](./FE-0018-sdk-script-ships-inside-each-build.md) | The SDK script is one file built with esbuild (`zappyo-sdk.js`) and ships inside each game build | Accepted |
| [FE-0019](./FE-0019-example-games-and-their-browser-check.md) | The SDK examples are plain-script games built by copying, with Phaser 4, and run in the real player in a browser test | Accepted |
| [FE-0020](./FE-0020-minimal-game-page-cache-index-and-player-loading.md) | The minimal game page: a one-minute cache until the API sends refreshes, no indexing, and the player in its own file | Accepted |
| [FE-0021](./FE-0021-admin-preview-source-and-debug-log.md) | The admin preview: the API's address checked by the player, a new address from the next frame, and a debug log in the package | Accepted |
| [FE-0022](./FE-0022-wait-for-a-late-sdk-hello-after-load.md) | After the frame's `load`, wait half a second for a late SDK hello | Accepted |
| [FE-0023](./FE-0023-game-images-pick-their-media-variant.md) | Game images pick their media variant with a `next/image` loader | Accepted |
| [FE-0024](./FE-0024-ad-slot-placeholders-and-reserved-sizes.md) | Ad slots reserve their size with CSS and show placeholders only when asked | Accepted |
| [FE-0025](./FE-0025-player-session-in-the-browser-and-closed-registration.md) | The player session lives in the browser, and closed registration hides every account page | Accepted |
| [FE-0026](./FE-0026-account-library-sync-and-saved-progress.md) | The account keeps the player's library and progress; the device keeps a copy, emptied at logout | Accepted |
| [FE-0027](./FE-0027-touch-targets-and-the-phone-header.md) | Touch targets grow invisibly to 44px, and the phone header folds its search into a pill | Accepted |
| [FE-0028](./FE-0028-maintenance-page-written-by-the-proxy.md) | The proxy writes the maintenance page itself, reading the switch at most every 30 seconds | Accepted |
| [FE-0029](./FE-0029-a-failed-ad-slot-keeps-its-room-while-seen.md) | A slot whose ad failed keeps its room while it is seen, and closes once off the screen | Accepted |
| [FE-0030](./FE-0030-bot-check-adapter-and-per-page-csp-sources.md) | The bot-check adapter (hook and component, script on demand), the exact pages given the bot-check and upload CSP sources, the upload origin fallback and the test site key (the per-page sources were replaced by FE-0034) | Accepted |
| [FE-0031](./FE-0031-analytics-client-page-markers-and-public-ids.md) | The analytics client (one per page, batches, beacon, in-memory tab id), page markers for page views, public game and category ids, the player's ready signal, feature-flag handling and the Google Analytics adapter | Accepted |
| [FE-0032](./FE-0032-browser-error-tracking-after-consent-and-csp-reports.md) | Sentry's browser SDK loads only with a DSN and analytics consent and stops when it is withdrawn; boundaries, unhandled errors and API contract errors report; `connect-src` names the ingest host only with a DSN; the policy (report-only then, enforced since FE-0034) reports to `/api/v1/security/csp-reports` (`report-uri`, `report-to`, `Reporting-Endpoints`); browser source maps stay off | Accepted |
| [FE-0033](./FE-0033-javascript-budget-and-lighthouse-gates.md) | The JavaScript budget (240 KiB shared by every page, 30 KiB more per page, 40 KiB for the game page, gzipped scripts of the HTML), `sideEffects` and click-only code on demand, and the Lighthouse gates (LCP, layout shift and accessibility fail; blocking time and the performance score warn) | Accepted |
| [FE-0034](./FE-0034-enforced-content-security-policy.md) | The website's policy is enforced (`upgrade-insecure-requests` only over HTTPS); every Playwright test fails on a policy violation; the built client bundle is scanned in CI; the bot-check widget is the one third party allowed before consent, on protected-form pages only | Accepted |
| [FE-0035](./FE-0035-cross-origin-isolated-game-pages.md) | Only the game page of a hosted game with cross-origin isolation on is isolated (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, set by the proxy from a 30-second per-game cache); no ads there; arriving and leaving are full page loads; the game document gets CORP `cross-origin` and media files CORP `same-site` | Accepted |
| [FE-0036](./FE-0036-cookiebot-consent-adapter.md) | Cookiebot is one more consent adapter: `COOKIEBOT` with its Domain Group ID (a UUID); its script `async` with the nonce, `data-blockingmode="none"` and `data-consentmode="disabled"` (Zappyo alone sends Consent Mode updates); statistics → analytics, marketing → ads; `renew()` for Cookie settings; its `.com` hosts in the policy only while it is chosen; tests fake `uc.js` | Accepted |
| [FE-0037](./FE-0037-header-search-beside-the-logo-and-a-plain-heart.md) | From 640px the header's search box starts where the open sidebar ends (232px), right after the logo, and the header menu follows it; the header's heart is a 40×40 icon without a number | Accepted |
| [FE-0038](./FE-0038-themed-select-checkbox-and-radio.md) | Dropdowns, checkboxes and radio buttons are the browser's own controls drawn in our look: `Select` through `appearance: base-select` (Firefox keeps its own list for now), `Checkbox` and `Radio` in `packages/ui` | Accepted |

Every decision above is `Accepted`. A decision that a later one changes keeps its status and carries a
"Changed by" or "Amended" note at the top (FE-0001, FE-0004, FE-0005, FE-0016, FE-0024, FE-0027, FE-0030, FE-0032); one that is
replaced as a whole becomes `Superseded`. A new decision may start as `Proposed`, the working default until
the owner confirms it before the phase that depends on it starts.

## Related project-wide decisions

| # | Decision |
|---|---|
| [0016](../../decisions/0016-game-hosts-under-play-zappyo-games.md) | Serve every game from its own host under `play.zappyo.games` |
| [0006](../../decisions/0006-zod-schemas-are-the-single-contract.md) | Zod schemas are the single contract |
| [0008](../../decisions/0008-same-origin-api-through-the-proxy.md) | Browsers reach the API through the same origin as the page |
| [0013](../../decisions/0013-uuid-v7-ids-and-random-game-keys.md) | UUID v7 ids and a random, permanent game key |
