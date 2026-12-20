# BE-0007 — The proxy serves game files from storage; previews need a signed token

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `infrastructure/proxy`, `game-builds` module (`/internal/preview-check`, `/internal/game-origin-check`), `packages/storage`, the worker's header logic, the admin preview screen |

## Context

Game files are untrusted, can be very large, and must be served from an isolated origin per game
([decision 0016](../../decisions/0016-game-hosts-under-play-zappyo-games.md)). The spec says the application
backend must not become a bottleneck when thousands of visitors load large game assets, draft builds must
stay private, admins must preview untrusted games without exposing their admin session, and there must be an
emergency way to disable a game.

Different games also need different response headers: a Content-Security-Policy built from the game's
network allowlist, a Permissions-Policy from its runtime config, and cross-origin isolation headers for a few
games only.

## Decision

1. **The reverse proxy serves game files straight from the `zappyo-games` bucket.** It maps
   `{gameKey}.<GAME_DOMAIN>/{buildId}/<path>` to `games/{gameKey}/builds/{buildId}/<path>`. The API and the
   worker are not in the path of file bytes. Cloudflare caches the responses.
2. **Per-file headers are decided once by the worker** and stored with each object: `Content-Type`,
   `Content-Encoding`, `Cache-Control`, and isolation headers for builds that need them. *As built:* S3
   cannot store CORP or COEP as object headers, so an isolated build's files carry the metadata
   `isolation: on` and the proxy adds the two headers from it
   ([storage.md](../storage.md) section 5).
3. **HTML documents are gated.** For an HTML document on the game domain the proxy first asks the API
   (`GET /internal/game-origin-check`). The answer says whether the game may be served and gives the per-game
   headers (CSP, Permissions-Policy, isolation). The API answers from Redis and the proxy caches the answer
   briefly. Other file types skip this call.
4. **Previews use a separate host and a signed token.** Draft builds are served only on
   `preview-{gameKey}.<GAME_DOMAIN>`. For every request there, the proxy calls `GET /internal/preview-check`.
   The short-lived signed token (issued to an admin with `games.preview`) is the first segment of the
   path, `/{token}/{buildId}/<path>`, so the game's own relative asset requests carry it without a cookie
   (changed 2026-12-06, see Consequences). Preview responses are `no-store`, send
   `Referrer-Policy: no-referrer`, and bypass the CDN cache.
5. **Admin and player cookies never exist on the game domain.**

## Why

- Large downloads cost the API nothing; the CDN and the proxy do the work.
- The gate on HTML documents gives an emergency off switch and per-game security headers without touching
  every file request.
- Headers that depend on admin settings come from the API at request time, so changing a setting does not
  require rewriting thousands of stored objects.
- A preview is as isolated as a published game: the previewed code runs on the game domain and has no admin
  session to steal.
- A token that names one game, one build and one admin, and expires in minutes, limits what a leaked preview
  link can do.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Proxy serves from storage; API gates HTML only (chosen) | Fast, isolated, controllable | The proxy configuration is more than a static file server; needs careful testing |
| API streams game files | Full control in code | The API becomes the bottleneck the spec warns about |
| Fully static serving, all headers stored on objects, no gate | Simplest proxy | No quick off switch; every settings change rewrites object headers; CSP cannot follow settings |
| Signed storage URLs for previews, straight from Garage | No proxy logic | Each asset needs its own signed URL, so relative paths inside the game break |
| Preview on the admin origin | Easy auth | Untrusted code would run with access to the admin session. Never acceptable. |

## Consequences

- The proxy needs an "ask the API first" step for HTML documents and for the preview host. Nginx, the chosen
  proxy ([decision 0014](../../decisions/0014-nginx-as-the-reverse-proxy.md)), does this with its
  `auth_request` feature; the exact configuration lives in `infrastructure/proxy/`.
- If the API is down, already-cached HTML keeps being served by the CDN and the proxy's short cache; new
  HTML requests fail closed after that. Non-HTML files are unaffected.
- HTML documents get a short cache lifetime so disabling a game and header changes take effect quickly. All
  other files stay immutable for a year.
- Turning isolation on or off for a game does rewrite its stored objects: the `apply-build-headers` job
  copies each file of every ready build of the game onto itself with the new metadata. Every other per-game header
  (CSP, Permissions-Policy) still comes from the gate at request time.
- **Open point (resolved 2026-12-06, see the outcome below):** the preview cookie is set on the game domain while the game is shown
  inside an iframe on the admin site, which makes it a third-party cookie. Browsers treat these differently.
  The plan step must test Chrome, Firefox and Safari. If it is unreliable, the fallback is to put the token
  in the URL path (`/{token}/{buildId}/…` on the preview host) so relative asset URLs carry it without a
  cookie, or to open previews in a separate tab. Record the outcome here and move the status to `Accepted`.
  **Update 2026-12-05:** game hosts are now subdomains of the main domain
  ([decision 0016](../../decisions/0016-game-hosts-under-play-zappyo-games.md)), so the preview host is the same site as the admin site and this
  cookie is first-party, which browsers accept inside iframes. The three-browser test still runs.
  **Update 2026-12-06 (P2-PL-01): the token goes in the path, not in a cookie.** Two facts made the cookie
  unreliable: in local development and tests the admin panel (`localhost`) and the preview hosts
  (`preview-{gameKey}.games.localhost`) are different sites, and in production they become different sites
  again once `play.zappyo.games` is on the Public Suffix List (decision 0016, P8-PL-09). In both cases the
  cookie is third-party inside the admin's iframe, which Safari and Firefox block. The path token works the
  same everywhere. A game can read its own URL and so its token, but the token only opens the preview of
  that one build, which the game already is; it expires in minutes and names one admin.
  **Outcome (P2-BE-19, 2026-12-06):** built with the token in the path.
  `tests/e2e/scenarios/05-admin-previews-the-game.spec.ts` runs on desktop Chromium, Firefox and WebKit
  and on phone Chromium and WebKit. In every project the preview plays inside an iframe on the admin
  origin, through the real proxy and API. Its relative asset requests carry the token, the per-game policy
  blocks a host that is not allowed, and another site cannot frame it.
- Cross-origin isolation must also be tested with a real threaded build before it is offered.
  **Update 2026-12-19 (P8-FE-12):** tested with our own threaded test game (`sample-threaded-worker.zip`,
  a page and a worker sharing memory), uploaded and published through the real pipeline and proxy, in
  Desktop Chromium, Firefox and WebKit and Phone Chromium and WebKit
  (`tests/e2e/real-builds/cross-origin-isolation.spec.ts`). It needed the website's game page to be
  isolated too, and one change here: an isolated game's HTML document is served with
  `Cross-Origin-Resource-Policy: cross-origin` instead of `same-origin`, so the isolated page may frame it
  ([FE-0035](../../frontend/decisions/FE-0035-cross-origin-isolated-game-pages.md)). A real threaded Unity
  or Godot export has not been tried.

## When to revisit

If game traffic outgrows one server, move game delivery to a CDN-native setup (object storage as the CDN
origin, with the gate implemented at the edge). The URL layout and the token design are meant to survive
that move.
