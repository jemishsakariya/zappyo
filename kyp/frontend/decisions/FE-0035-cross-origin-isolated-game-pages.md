# FE-0035 — The game page of a cross-origin isolated game is isolated too

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-19 |
| **Decided by** | The team, while building P8-FE-12 and P8-AD-15 |
| **Affects** | `apps/web/proxy.ts`, `apps/web/lib/cross-origin-isolation.ts`, `apps/web/lib/request-page-isolation.ts`, `apps/web/services/game-isolation.service.ts`, `apps/web/app/(catalog)/games/[slug]/page.tsx`, `apps/web/features/game/components/cross-origin-isolated-page.tsx` and `features/game/lib/isolated-page-navigation.ts`; the proxy templates `game-maps.inc.template`, `game-file.inc.template`, `media-locations.inc.template`; the admin hint (`apps/admin/features/games/components/game-configuration-form.tsx`); completes the page part of [BE-0007](../../backend/decisions/BE-0007-proxy-served-game-files-and-preview-token.md) and [../../backend/game-pipeline.md](../../backend/game-pipeline.md) section 10 |

## Context

A game can be marked "Cross-origin isolation" in its runtime configuration (P2-BE-23): a multithreaded
WebAssembly build (some Unity and Godot exports) needs `SharedArrayBuffer`, which a browser gives only to a
document that is cross-origin isolated. Since Phase 2 the game domain sends the game's own documents
`Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`, every file of the build gets
`Cross-Origin-Resource-Policy` and `Cross-Origin-Embedder-Policy`, and the player adds
`cross-origin-isolated` to the iframe's `allow` attribute.

That is not enough. A frame is isolated only when its parent document is isolated too, and the website's
game page sent neither header. Measured before this change with our own threaded test game
(`tests/fixtures/samples/threaded-worker`, `sample-threaded-worker.zip`) on the dev stack: with the option
on, the game page had no COOP or COEP, and the game reported `crossOriginIsolated` false and no shared memory
in Desktop Chromium, Desktop Firefox and Desktop WebKit alike.

## Decision

1. **Only the game page of a hosted game with the option on is isolated.** `proxy.ts` sends
   `/games/{slug}` the headers `Cross-Origin-Opener-Policy: same-origin` and
   `Cross-Origin-Embedder-Policy: require-corp` when the game is not an external game and
   `play.isCrossOriginIsolated` is true. Every other page (home, lists, search, blog, account pages, the
   game page of every other game, 404) is unchanged. An external game's page is never isolated: the
   other site's frame could not load inside it.
2. **`require-corp`, not `credentialless`.** WebKit does not support `credentialless`; `require-corp` is
   the value Chromium, Firefox and WebKit all know, and it is the one tested in all three.
3. **How the proxy knows.** The proxy reads each game's switch from the API's public game resource
   (`GET /v1/games/{slug}` at the internal address, 2-second limit) through a small per-game cache
   (`createGameIsolationSource`): an answer is kept for 30 seconds, at most 1,000 games are remembered (the
   oldest is forgotten first), two requests for one game share one call, and when the API cannot be
   reached the last answer is kept (no answer yet means "not isolated"). The Next.js data cache does not
   work in the proxy, so it cannot be used here.
4. **The page render is told by a request header.** The proxy removes any `x-zappyo-page-isolation` a
   visitor sent and sets it to `on` for an isolated page. The game page reads it (`isIsolatedPageRequest`)
   so the headers and the page always agree within one response.
5. **What is off on the isolated page.** With COEP `require-corp`, the page may load nothing from another
   site that does not say it allows it. So the page draws **no ad slot** (`game_below_player`,
   `game_sidebar`) and the player gets **no ad breaks**: no pre-game advert, and a game's mid-game ad
   request is refused at once, without a pause. Third-party frames and scripts that do not send CORP or COEP
   are blocked by the browser there: the bot check in the report dialog (Turnstile), the consent tool and
   Google Analytics may not work on that one page (see Consequences).
6. **What the proxy sends so the page still works.** The game's HTML document, framed by the isolated page
   from another site, gets `Cross-Origin-Resource-Policy: cross-origin` (a page with COEP `require-corp`
   frames a document from another origin only if it says so); who may frame it is still only the website,
   by the document's own `frame-ancestors`. The build's other files keep `same-origin`. Media files (game
   icons and artwork on the page) get `Cross-Origin-Resource-Policy: same-site`: the media host is the
   website's own site (`zappyo.games` and `assets.zappyo.games`; `localhost` on the dev stack).
7. **Arriving and leaving are full page loads.** Headers belong to a document, and Next.js's client
   navigation keeps the first document, so a game page reached by a link would not be isolated, and a page
   reached from it would stay isolated. `CrossOriginIsolatedPage` (rendered only on the isolated page)
   reloads the page when its document was loaded at another address (read from the document's navigation
   entry), turns every click on one of our links into a full load while on the page (capture phase, before
   Next.js's link handler, which skips clicks already handled), and reloads once when the page changes by
   another way (the Back button).

## Why

- Isolating every page would turn off ads, the bot check and the consent tool on the whole site for the
  sake of a few games. Isolating only the game pages that need it keeps the cost on those pages.
- `require-corp` works in every engine the website supports; `credentialless` would leave Safari and every
  iPhone browser without isolation.
- The proxy is the one place that sets response headers per request; the page itself cannot set them. A
  short per-game cache keeps the proxy from asking the API on every request, as the maintenance and policy
  settings already do (`createSettingsSource`).
- A full page load on the way in and out is the only way to get a document with the right headers; a
  reload after a client navigation costs one extra request on a page that is rarely reached this way.

## Alternatives considered

- **Isolate every page.** Every ad, the consent tool, Google Analytics and the bot check would need CORP or
  COEP from their providers. Rejected.
- **`Cross-Origin-Embedder-Policy: credentialless`.** Lets cross-origin scripts without CORP load without
  cookies, so some third parties would keep working. Not supported by WebKit. Rejected for now; it could be
  sent to Chromium and Firefox only later, but then the page would differ by browser.
- **Mark every link to an isolated game as a plain `<a>` (no client navigation).** The website does not
  know, when it draws a game card, whether that game is isolated, and every list, search result and
  related-games panel would need to. Rejected in favour of the page fixing its own document.
- **Open the game in a separate, isolated window or a page of its own (`/games/{slug}/play`).** A new
  route and a different player for a few games. Rejected.
- **Ask the API on every request.** One API call for every page view of every game. Rejected in favour of
  the 30-second cache.

## Consequences

- **How soon a change shows.** After an admin turns the option on or off, the stored file headers change
  when the `apply-build-headers` job has run, the game document's headers within the 5 seconds the
  nginx proxy keeps the origin check's answer (the API clears its own copy on save), and the page's
  headers within the website proxy's 30 seconds. Until all
  agree, the game may start without shared memory. The admin hint says a change reaches the game within a
  minute or two.
- **Third parties on that page.** Ads are off by design. The consent banner, Google Analytics and the bot
  check in the report dialog depend on their providers sending CORP (scripts) or COEP and CORP (frames);
  the tests cannot reach Google or Cloudflare, so this is **not verified**. A visitor who cannot send a
  report from an isolated game's page can still report from another browser or the contact page.
- **`Cross-Origin-Opener-Policy: same-origin`** cuts the link to any window the page opens on another site,
  and to any window that opened it. The website's own links to other sites already open with `noopener`
  (`features/navigation/lib/navigation.ts`), so nothing relies on that link.
- **The admin preview is not isolated.** The preview page lives in the admin panel, which sends no COOP or
  COEP, so a threaded game runs without shared memory there. The website is where isolation is tested.
- **Verified** with our own threaded game (`tests/e2e/real-builds/cross-origin-isolation.spec.ts`): on
  → the page sends the headers, the game reports `crossOriginIsolated` true and the worker's answer through
  shared memory; off → no headers and no shared memory; reached by a link → isolated, and the link back is a
  plain page again; in Desktop Chromium, Desktop Firefox, Desktop WebKit, Phone Chromium and Phone WebKit.
  A real Unity or Godot threaded export has not been tried (none of our engine samples is threaded).
- **A Playwright limit in Firefox:** Playwright cannot read inside the game's frame on an isolated page in
  Firefox (the frame shows no address), though the game runs. So the test game also reports its result by
  a request to its own host (`report?…`), which the test reads in every browser.
- The game page reads a request header, which it may: every page is already rendered per request for the
  policy's nonce (FE-0034).
