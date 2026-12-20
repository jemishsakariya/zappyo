# Game Player, Adapters and Game SDK

The game player is the part of the game page that loads and shows a game. It is the most important piece of
the frontend. This file describes how it works, how it supports many kinds of games through adapters, and
how a game can talk to Zappyo through the optional SDK.

> **Status:** built. The player, the adapters and the SDK in Phase 2
> ([plans/phase-2-game-management.md](./plans/phase-2-game-management.md)), the full game page in Phase 3,
> in-game ads in Phase 5, the report link in Phase 6 and the player's analytics in Phase 7. Checked against
> the code in P8-FE-10 (2026-12-17). Not yet verified with a real build: Construct and Unity's
> decompression fallback (section 14).

Code: `packages/game-adapters` (player core and adapters), `packages/game-sdk` (the SDK),
`apps/web/features/player` (the website's wrapper). The admin panel reuses the same core to preview builds.

How builds are processed and served is backend work: see
[../backend/game-pipeline.md](../backend/game-pipeline.md).

---

## 1. Ground rules

1. **A game is untrusted code.** Even after scanning. It never runs on the website's own origin.
2. **Every game runs in a sandboxed iframe** on its own host under the game domain:
   `https://{gameKey}.<GAME_DOMAIN>/{buildId}/<entryPoint>`.
   Each game has its own subdomain, so its browser storage is separate from every other game and from the
   website.
3. **The iframe is created only after the visitor presses Play.** Browsing the homepage, lists or a game
   page never downloads a game.
4. **The host and the game talk only through `postMessage`.** Every message is checked: origin, source
   window, shape, session id, and whether the game is allowed to use that feature.
5. **No login data ever goes to a game.** No cookies, no tokens, no user id, no email.
6. **Games work without the SDK.** The SDK only unlocks extras.
7. **We do not change uploaded game files.**

See [decisions/FE-0004-game-loads-on-play-in-a-sandboxed-iframe.md](./decisions/FE-0004-game-loads-on-play-in-a-sandboxed-iframe.md)
and the root decision
[0016](../decisions/0016-game-hosts-under-play-zappyo-games.md).

## 2. What the player receives

The game page gets a **playable game** object from the API (public schema; no internal fields):

| Field | Meaning |
|---|---|
| `gameId`, `slug`, `title` | Identity |
| `gameKey` | The game's subdomain on the game domain |
| `activeBuildId`, `entryPoint` | Which build to load and its start file |
| `integrationMethod` | `ZIP_UPLOAD`, `FOLDER_UPLOAD`, `EXTERNAL_URL` or `CUSTOM` |
| `engine` | `UNITY_WEBGL`, `HTML5`, `PHASER`, `GODOT`, `CONSTRUCT`, `PLAYCANVAS`, `THREEJS`, `EXTERNAL_IFRAME`, `CUSTOM` |
| `externalUrl` | Only for external iframe games |
| `aspectRatio` | For example `16:9`. Sets the stage shape. |
| `orientation` | `LANDSCAPE`, `PORTRAIT` or `ANY` |
| `supportedDevices` | `DESKTOP`, `TABLET`, `PHONE` |
| `supportsFullscreen` | Whether the Fullscreen button is shown |
| `requiresWebGL`, `requiresKeyboard` | Requirements checked before loading |
| `permissions` | Extra browser features this game is allowed (see section 6) |
| `capabilities` | SDK features this game may use (see section 9) |
| `loadingTimeoutSeconds` | How long to wait before showing a timeout |
| `adsEnabled` | Whether ads may run for this game |
| `iconUrl`, `artworkUrl` | Images for the idle and loading screens |

**As built (P2-BE-27):** the API gives these fields as `play` in `GET /v1/games/{slug}` (`GamePlaySchema`,
[../backend/decisions/BE-0011-minimal-public-game-resource-in-phase-2.md](../backend/decisions/BE-0011-minimal-public-game-resource-in-phase-2.md)),
with the title and images beside it. The names as built: `buildId` (for `activeBuildId`) and
`isFullscreenAllowed` (for `supportsFullscreen`), plus `sandboxFlags`, `isCrossOriginIsolated`,
`minMemoryMb` and, for hosted games, `runtimeParameters`. `requiresKeyboard` is the game's desktop-only
setting (a desktop-only game also lists only `DESKTOP`); `requiresWebGL` is true for Unity, Godot,
PlayCanvas and three.js. `gameId` is the page's `id` (Phase 3) and `adsEnabled` is the page's
`isAdsEnabled` (Phase 5), both beside `play`, not in it.

The player builds the iframe URL from `gameKey`, `activeBuildId` and `entryPoint` plus the game domain from
configuration. Because the build id is part of the URL, a published build is immutable and can be cached
forever by the CDN.

## 3. Player states

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> checking: visitor presses Play
    checking --> unsupported: device or browser cannot run it
    checking --> rotate: wrong orientation
    rotate --> checking: device rotated
    checking --> loading: checks pass
    checking --> advert: checks pass and a pre-game ad is allowed
    advert --> loading: the ad ended, failed or timed out
    loading --> playing: game is ready
    loading --> timeout: no "ready" in time
    loading --> error: frame failed to load
    playing --> error: game reports a fatal error
    playing --> loading: Restart
    timeout --> loading: Retry
    error --> loading: Retry
    unsupported --> [*]
```

| State | What the visitor sees | What happens |
|---|---|---|
| `idle` | Dimmed artwork, icon, title, big Play button, device line. On a stage under 320px tall (a phone, a wide game) the big icon is left out so the rest fits; the action bar below still shows the icon | Nothing is downloaded. No iframe exists. |
| `checking` | Nothing of its own: drawn like `loading` | Browser, WebGL, device and orientation checks (section 7). They run as Play is pressed, so the state never reaches the screen. |
| `unsupported` | A clear reason: "This game needs a keyboard, so it is desktop only." / "Your browser does not support WebGL." plus links to other games (the website's, around the player) | No iframe is created. |
| `rotate` | "Rotate your device" prompt | Waits for the right orientation, then continues. |
| `advert` | "Advertisement" / "Your game starts after this short ad.", with the ad drawn over it by the page | The pre-game ad (P5-FE-10; ads-and-consent.md section 5). No iframe yet and no loading timer. Whatever the ad comes to (shown, skipped, no fill, error, the guard), the game loads next: `AD_FINISHED` is the only way out. |
| `loading` | Icon, "Loading {title}…", progress bar | The iframe is created. Progress is real when the game reports it; otherwise the bar is indeterminate. The timeout clock runs. |
| `playing` | The game fills the stage | Focus moves into the game. A play session is counted. The game is added to recently played. |
| `timeout` | "This game is taking too long to load." + Retry + "Report a problem" (on the website's game page, which opens the report dialog; section 12) | The iframe is removed. |
| `error` | "The game could not be loaded." + Retry + "Report a problem" (as for `timeout`) | The iframe is removed. The failure is recorded for analytics. |

Rules:

- The state machine is plain code with no React inside, so it can be unit-tested alone
  (`packages/game-adapters/src/player/player-machine.ts`). A move the diagram does not have is ignored.
  The loading timeout is the machine's own timer: it starts on every move into `loading` and stops on
  every move out.
- Every transition emits one player event, and leaving `playing` emits `session-end` first. The website
  listens to these for analytics and recently played (section 12: `play-click` is `onPlayClick`,
  `load-start` is `onLoadStart`, `ready` is `onReady`, `error` is `onError`, `timeout` is `onTimeout`,
  `session-end` is `onSessionEnd`); `unsupported`, `rotate-needed`, `rotated` and `pre-game-ad` complete
  the list. The load after a pre-game ad is a `load-start` with cause `play`. The
  admin preview listens to show a debug log. `ready` carries the load time and `session-end` the session
  length, both measured by the machine.
- An `error` has a reason: `frame-failed` (the frame could not load) or `game-error` (the game sent
  `fatal_error`, while loading or while playing).
- "Restart" removes the iframe and creates a new one. It does not count as a new page view and does not use
  up a retry.
- Retry works 3 times in a row (timeouts and errors together), then only "Report a problem" and related
  games are offered. The count starts again once the game becomes ready.
- Leaving the page or closing fullscreen never leaves a game running in a hidden iframe.

### The player in code

Built in P2-FE-10 ([FE-0017](./decisions/FE-0017-player-controller-hook-and-stage.md)), in
`packages/game-adapters/src/player/`:

| Part | What it does |
|---|---|
| `createPlayerController` | Everything but drawing, with no React. Resolves the adapter and builds the frame once: a failure is a `problem` (`no-adapter` or a `FrameBuildError` code), shown as the error screen without Play, and reported through `onProblem`. Runs `adapter.checkSupport` as Play is pressed and again on every resize or orientation change in `rotate`. Follows each frame with `adapter.attach` (`onReady` → `READY`, `onFatalError` → `FAILED` `game-error`, `onProgress` → the bar) and stops following it when the frame is replaced or removed. |
| `useGamePlayer` | One controller per mounted player, read with `useSyncExternalStore`; started on mount, stopped on unmount (which ends a running session with cause `leave`). Returns the view, the game, Play, Retry, Restart, Start over, fullscreen, `canRestart` and `canFullscreen`, and `bindContainer` and `bindFrame` for the stage, so the website's action bar uses the same object. |
| `GamePlayerStage` | Draws one screen per state over the stage, and the iframe only in `loading` and `playing`, with a new React `key` per frame load. While loading, the iframe already fills the stage under the loading screen. |
| `GamePlayer` | The hook and the stage in one element, for a page without an action bar (the admin preview). |
| `usePlayerDebugLog`, `PlayerDebugLogList` | The admin preview's log of player events, game messages and dropped messages (section 13). |
| `player-copy.ts` | Every word the player shows: the device line, the reason for each check, the warnings, the timeout, error and rotate screens. |

- The player is made once per game: the page gives it `key={game.gameKey}`.
- `frame-failed` has no source yet: browsers report no error for a frame that cannot load, so such a frame
  ends in `timeout`.
- Focus follows the state when the visitor's focus was in the player (or nowhere): into the game when it
  plays, to the screen's button (Play, Retry, Try again), otherwise to the stage. Focus elsewhere on the
  page is left alone, and nothing moves on first render.
- A game with no retries left shows only "Report a problem" (when the page gives `onReport`).
- `onReport` (decision 0028 section 8, P6-FE-08): when the page gives it, the timeout, error and "not set up
  correctly" screens show "Report a problem", which calls it with the reason to pre-select, `NOT_LOADING`
  (`NOT_LOADING_REPORT_REASON`, the game report's own key). The website's game page passes it
  (`GamePagePlayer`, `PlayerFrame`): it leaves fullscreen and opens the report dialog with "Game not loading"
  chosen (`features/game-report`, P6-FE-08); the admin preview passes nothing and its screens are unchanged. It replaced the earlier
  `onReportProblem`, which no page used.

## 4. Adapters

An adapter knows how to load **one kind** of game. All adapters share one interface, and the player only
talks to that interface. Supporting a new kind of game means adding an adapter and registering it; the
player and the game page do not change.

### The interface

Built in P2-FE-06 (`packages/game-adapters/src/types.ts`):

```ts
/** Loads one kind of game inside the player. */
interface GameAdapter {
  /** Unique name: 'hosted-html5', 'unity-webgl', 'external-iframe' or 'custom'. */
  readonly name: AdapterName;

  /** True when this adapter should load the given game. */
  readonly canHandle: (game: PlayableGame) => boolean;

  /** Says whether this browser and device can run the game, and why not (section 7). */
  readonly checkSupport: (game: PlayableGame, environment: BrowserEnvironment) => CheckResult;

  /** What the visitor should know before playing here; never stops the game (section 7). */
  readonly warnings: (game: PlayableGame, environment: BrowserEnvironment) => readonly LoadWarning[];

  /** Builds the iframe URL, sandbox tokens and allow list. Throws FrameBuildError when it cannot. */
  readonly buildFrame: (game: PlayableGame, hosting: FrameHosting) => FrameSpec;

  /** Follows one frame load: messages, progress, ready and errors. Returns the messenger and a way to stop. */
  readonly attach: (context: AttachContext, callbacks: AdapterCallbacks) => AdapterHandle;
}
```

- `PlayableGame` is the frame's fields (`FrameGame`), the checks' fields (`GameRequirements`), the
  integration method, the SDK capabilities, the loading timeout and the memory hint (`minMemoryMb`, added by
  P2-FE-07). It is a union on the integration method (P2-FE-08): a `HostedPlayableGame` has a build id, an
  entry point and the runtime parameters (P2-FE-09), an `ExternalPlayableGame` has `externalUrl` instead.
- `AttachContext` gives the game, the frame element, the `FrameSpec` it was built from and the page's
  window. Messages are expected from the origin of the spec's `src`, so the same rule covers the game
  domain, an external site and the preview host.
- `AdapterCallbacks`: `onProgress` (only before ready), `onReady` (once per frame load), `onFatalError`
  (the SDK's `fatal_error`, while loading or playing), `onMessage` (every message that passed the checks)
  and `onDrop` (every dropped message, with its reason).
- `AdapterHandle`: the frame's host messenger (section 10), to answer requests and send pause, resume and
  mute, and `detach`, which stops listening to the frame and the page.

### The adapters

| Adapter | Handles | How it knows the game is ready | Notes |
|---|---|---|---|
| `hosted-html5` | Any hosted static build: HTML5, Canvas, Phaser, Construct, Godot, PlayCanvas, Three.js, plain JavaScript | SDK `game_ready` message if the game uses the SDK (its `sdk_hello` arrived before the iframe `load` event, or within half a second after it: WebKit delivers it a few milliseconds late, [FE-0022](./decisions/FE-0022-wait-for-a-late-sdk-hello-after-load.md)); otherwise half a second after the iframe `load` event | The default. Most games use this one. Engines do not each need their own player. |
| `unity-webgl` | Hosted Unity WebGL builds | Same as above (without the SDK, Unity's page is ready at `load` and Unity then shows its own loading bar) | Unity-specific checks (WebGL 2, WebAssembly) are in the shared checks; the adapter adds a warning on phones when the memory hint is at least 100 MB (`LARGE_UNITY_BUILD_MB`). Correct MIME types and `Content-Encoding` for `.wasm`, `.data`, `.br`, `.gz`, `.unityweb` are the proxy's job, not the adapter's. |
| `external-iframe` | Games at a trusted external HTTPS URL | Same as `hosted-html5` (the shared `attachFrame`) | Uses `externalUrl` instead of the game domain (`buildExternalFrameSpec`: `https` on the default port, no user name or password), with exactly the sandbox and `allow` list of a hosted game. The URL's domain must be on the trusted list (checked by the backend when saved and every day), and the website's `frame-src` allows only the trusted domains ([FE-0016](./decisions/FE-0016-external-frame-hosts-from-public-settings.md)). We never try to get around a site that forbids embedding. A blocked frame cannot be seen from our page (browsers fire `load` on it too): the daily check hides the game, and a frame that never loads ends in the timeout state. |
| `custom` | Games with the custom integration method or the custom game type (Method D) | Same as `hosted-html5` | Loads like a hosted build and is asked first. Its options come from the runtime config, which the frame builder reads for **every** hosted game: the entry point, the runtime parameters (the URL's query string, each name and value encoded) and the sandbox tokens and features on the fixed allowlists, so no configuration can add a forbidden token. |

### The registry

- `registry.ts` holds the list of adapters in order (`GAME_ADAPTERS`). The player asks each one
  `canHandle(game)` and uses the first that says yes (`resolveAdapter`). `custom` and `external-iframe` are
  checked before the general ones.
- If no adapter can handle a game, the player shows the error state and logs it. This is treated as a bug
  in configuration.
- The mapping from `engine` to adapter is data, not `if` statements spread in the code
  (`adapters/adapter-names.ts`): the `EXTERNAL_URL` and `CUSTOM` integration methods decide whatever the
  engine; an uploaded build goes by its engine. Each adapter's `canHandle` compares its own name with
  `adapterNameFor(game)`.

## 5. The iframe

Created by the player from the adapter's `FrameSpec`:

| Attribute | Value |
|---|---|
| `src` | The game URL on the game domain, with the runtime parameters as its query string (or `externalUrl`) |
| `title` | "{game title} game" |
| `sandbox` | See the table below |
| `allow` | See section 6 |
| `referrerpolicy` | `strict-origin-when-cross-origin` |
| `loading` | Not used. The iframe does not exist until Play. |
| `allowfullscreen` | Not used. The host makes the **container** fullscreen (section 8). |

`buildFrameSpec` in `packages/game-adapters/src/frame/` builds these attributes; nothing else may. It refuses
(`FrameBuildError`) a missing or malformed game domain, a bad game key or build id, an entry point that is
not a plain relative path inside the build (no empty, `.` or `..` parts, back slashes or control characters;
each part is percent-encoded), and a game whose host equals the host of the page that frames it.
The admin preview's frame comes from `buildPreviewFrameSpec`: the API's preview address, checked by
`buildPreviewUrl`, with the same sandbox and `allow` list (section 13).

### Sandbox tokens

| Token | Given? | Why |
|---|---|---|
| `allow-scripts` | Always | Games are JavaScript. |
| `allow-same-origin` | Always | The game needs its own storage (`localStorage`, IndexedDB; Unity caches there). This is safe **only because** the game's origin is never the website's origin (it runs on its own host under the game domain, [decision 0016](../decisions/0016-game-hosts-under-play-zappyo-games.md)). A game must never be served from the website's own origin. |
| `allow-pointer-lock` | Always | Mouse-look in 3D games. |
| `allow-orientation-lock` | When the game sets an orientation | Lets the game lock the screen orientation in fullscreen. |
| `allow-popups` | Only if the game's `sandboxFlags` (runtime config) include it | Off by default. Opens a new tab, never replaces ours. |
| `allow-forms` | Only if the game's `sandboxFlags` (runtime config) include it | Off by default. |
| `allow-modals` | Never | No `alert` boxes blocking the page. |
| `allow-downloads` | Never | A game may not start a download. |
| `allow-top-navigation` and variants | Never | A game may not move the visitor away from Zappyo. |
| `allow-popups-to-escape-sandbox` | Never | |

## 6. Browser permissions (the `allow` attribute)

Each feature is off unless listed. The base list is the same for every game; the rest is turned on per game
by an admin ("required browser permissions" in the game configuration).

| Feature | Default | Turned on by |
|---|---|---|
| `fullscreen` | On when the game allows fullscreen (`isFullscreenAllowed`) | — |
| `gamepad` | On | — |
| `autoplay` | On (the visitor has already clicked Play) | — |
| `accelerometer`, `gyroscope` | Off | Game permission `MOTION_SENSORS` |
| `microphone` | Off | Game permission `MICROPHONE` |
| `camera` | Off | Game permission `CAMERA` |
| `clipboard-write` | Off | Game permission `CLIPBOARD_WRITE` |
| `cross-origin-isolated` | Off | Game runtime config for multithreaded WebAssembly; needs the matching headers from the game domain and an isolated game page (below) |
| `geolocation`, `payment`, `usb`, `bluetooth`, `midi` and everything else | Off, always | Not available |

The game domain also sends its own `Permissions-Policy` and `Content-Security-Policy` headers. The iframe
attributes and the response headers both have to allow a feature for it to work, so both are built from the
same lists in `@zappyo/validation`: `GAME_BASE_FEATURES` and `GAME_PERMISSION_FEATURES`.

**The cross-origin isolated game page (P8-FE-12, [FE-0035](./decisions/FE-0035-cross-origin-isolated-game-pages.md)).**
A frame is cross-origin isolated only when the page around it is too. So the game page of a hosted game
with "Cross-origin isolation" on is itself isolated, and no other page is:

- `proxy.ts` sends that page `Cross-Origin-Opener-Policy: same-origin` and
  `Cross-Origin-Embedder-Policy: require-corp` (the value every browser engine supports). It reads each
  game's switch from `GET /v1/games/{slug}` through a per-game cache of 30 seconds
  (`apps/web/lib/cross-origin-isolation.ts`) and tells the page render by the request header
  `x-zappyo-page-isolation: on` (a visitor's own copy of that header is removed).
- On that page there are no ad slots and no ad breaks (no pre-game advert; mid-game ad requests are refused
  at once). Frames and scripts from other sites that do not allow it are blocked by the browser there.
- Arriving and leaving are full page loads (`CrossOriginIsolatedPage`): the page reloads itself when
  Next.js's client navigation brought it into another page's document, and a click on one of our links
  while on it loads the next page in a new document.
- The game's own HTML document is served with `Cross-Origin-Resource-Policy: cross-origin` so the isolated
  page may frame it; media files carry `same-site`.
- Verified in Desktop Chromium, Firefox and WebKit and Phone Chromium and WebKit with our threaded test game
  (`sample-threaded-worker.zip`, `tests/e2e/real-builds/cross-origin-isolation.spec.ts`): it reports
  `crossOriginIsolated` true and the answer its worker wrote to shared memory. A real threaded Unity or Godot
  export has not been tried. The admin preview is not isolated (the admin panel sends no COOP or COEP).

## 7. Checks before loading

Run in the `checking` state. They are plain functions in `packages/game-adapters/src/checks`.

They run in this order and the first that fails decides (`runChecks`):

| Check | Fails when | Result (reason code) |
|---|---|---|
| Device | The device type is not in `supportedDevices` | `unsupported` (`device-not-supported`) |
| Keyboard | The game needs a keyboard and the device has none | `unsupported` (`needs-keyboard`) |
| WebGL | Unity: the browser has no WebGL 2, whatever `requiresWebGL` says. Other games: `requiresWebGL` and no WebGL at all | `unsupported` (`no-webgl2` / `no-webgl`) |
| WebAssembly | Unity or Godot, and the browser has no WebAssembly | `unsupported` (`no-webassembly`) |
| Online | The browser reports it is offline | `unsupported` (`offline`): the player says "Check your connection" and offers Try again, which starts the player again from `idle` |
| Orientation | A phone, and the game wants landscape while it is held in portrait (or the reverse). A tablet or a desktop window plays letterboxed | `rotate` |

What the checks know about the browser comes from `detectEnvironment(window)`: a device with only touch
(coarse) pointers is a phone, or a tablet when the shorter side of its screen is at least 600 CSS pixels;
any mouse or trackpad (fine pointer) makes it a desktop. Browsers cannot tell whether a keyboard is
attached, so only a desktop is taken to have one. WebGL is tried on a canvas that is never added to the
page, and the context is freed at once.

Checks give a **reason code**; the wording lives in the player UI. The device line on the idle screen
("Desktop, tablet and phone" / "Desktop only · keyboard required") is built from the same data, so the
visitor is told before pressing Play.

A failed check is recorded as "unsupported", not as a load failure, so error rates stay honest.

An adapter can also give **warnings** (`adapter.warnings(game, environment)`, built in P2-FE-07): reason
codes the idle screen shows, which never stop the game and are not check results. The only one so far is
`large-build-on-phone`, from the Unity adapter.

## 8. Fullscreen and orientation

- Fullscreen is requested on the **player container**, not on the iframe. This keeps our overlays (exit
  button, rotate prompt, in-game ad overlay) on top of the game.
- A visible "Exit fullscreen" control is always present, and Esc works.
- Where the Fullscreen API is missing or refused (iPhone Safari), the player uses a "fill the screen" mode:
  the container becomes fixed and covers the viewport. Esc leaves it while the page has focus; a game that
  has focus keeps its keys, so the "Exit fullscreen" control is the way out there.
- On entering fullscreen on a phone, the player tries to lock the orientation the game wants. If the lock
  is refused, it shows the rotate prompt.
- The stage keeps the game's aspect ratio and letterboxes with the stage background colour.
- Fullscreen is offered only when the game allows it (`isFullscreenAllowed`) and the player shows no problem (`canFullscreen`).

## 9. The Game SDK

A small, optional JavaScript library (`packages/game-sdk`). A developer adds it to a game to use platform
features. Games install nothing else: its one dependency, `zod/mini`, is bundled into the script. It is
offered as one script file, and as the workspace package `@zappyo/game-sdk` (not on the npm registry yet).

### Public API

| Call | What it does | Needs capability |
|---|---|---|
| `GameSDK.initialize()` | Starts the handshake with the host. Returns a promise that resolves with the features this game may use. Safe to call when the game is not inside Zappyo: it resolves with no features, and every other call becomes a no-op. | — |
| `GameSDK.loadingProgress(percent)` | Reports loading progress (0–100) for the host's progress bar. | — |
| `GameSDK.gameReady()` | The game has loaded and can be shown. Ends the loading state. | — |
| `GameSDK.gameStarted()` | A round or level started. | — |
| `GameSDK.gamePaused()` / `GameSDK.gameResumed()` | The game paused or resumed. | — |
| `GameSDK.gameOver(score?)` | A round ended. A natural break. The score is optional. | — |
| `GameSDK.fatalError(message)` | The game cannot go on; the player shows its error screen. The text is only logged, never shown, and is cut to 500 characters. | — |
| `GameSDK.requestAd("interstitial")` | Asks for an ad at a natural break. Returns a promise that resolves when the game may continue, with a result: `shown`, `skipped`, `unavailable`. **It always resolves**, also when no ad can be shown. | `ADS_INTERSTITIAL` |
| `GameSDK.requestAd("rewarded")` | Asks for a rewarded ad. Resolves with `rewarded: true` only when the provider confirms the reward. | `ADS_REWARDED` |
| `GameSDK.saveProgress(data)` | Saves a small JSON value for this game, for a logged-in player with a confirmed email ([BE-0023](../backend/decisions/BE-0023-saved-progress-rules.md)); refused for visitors. | `PROGRESS` |
| `GameSDK.loadProgress()` | Returns the saved value, or `null`. | `PROGRESS` |

The host can also send to the game: `pause` and `resume` (for example around an ad, or when the tab is
hidden) and `mute`. The SDK exposes them as events: `GameSDK.on('pause', …)`.

`loadingProgress` is an addition to the list in the original spec. It is what makes "actual loading
progress when provided by the game" possible. `fatalError` is one too (P2-FE-11): it sends the protocol's
`fatal_error` message, on which the player already shows its error screen.

### How a game gets the SDK

Built in P2-FE-11 ([FE-0018](./decisions/FE-0018-sdk-script-ships-inside-each-build.md)):

- **The script.** `zappyo-sdk.js` is one minified file (`packages/game-sdk` `build`, made with esbuild
  from `src/script.ts`). The developer copies it **into the game build** and loads it with
  `<script src="zappyo-sdk.js"></script>`; the game header stays `script-src 'self'`. It defines one global,
  `window.ZappyoGameSDK`, the `GameSDK` object of the table above. Its size limit is 12 KiB gzipped
  (about 10.8 KB when built: about 33.7 KB minified, mostly `zod/mini`; 10,824 and 33,699 bytes on
2026-12-14), checked by a test.
- **The npm package.** `createGameSdk()` from `@zappyo/game-sdk` makes the same object, for games that
  bundle their own code. A test window can be passed in (`createGameSdk({ window })`).
- The worker suggests the `LIFECYCLE` capability for a build that has `zappyo-sdk.js` or the SDK bundled in
  ([../backend/game-pipeline.md](../backend/game-pipeline.md) section 9).

How it behaves (`packages/game-sdk/src/sdk.ts`):

- `initialize()` starts the handshake once; calling it again returns the same answer. A page that is not
  in a frame, or a host that does not answer within 3 seconds (`HANDSHAKE_TIMEOUT_MS`), means **no-op
  mode**: it resolves with no features and nothing is ever sent.
- Calls made before `initialize()` do nothing. Calls made while the handshake runs are sent once it is
  done, in order.
- Values are kept inside what the host accepts: progress is clamped to 0–100 and a number that is not
  finite is dropped; a score that is not finite is left out.
- A request for a capability the game lacks is refused at once, without a message. Every request has its
  own time limit (ads 120 seconds with the ad itself, `AD_TIMEOUT_MS`; progress 10 seconds,
  `REQUEST_TIMEOUT_MS`), after which it resolves like a refusal (`unavailable`, `false`, `null`): the host
  drops some messages without answering (section 10).
- `saveProgress` rejects (a `RangeError`) a value that is not JSON or is larger than 16 KiB; nothing is
  sent.
- `on('pause' | 'resume' | 'mute', listener)` returns a function that removes the listener.

### Capabilities

A capability is a feature an admin has turned on for one game ("SDK capabilities" in the game
configuration). The host checks the capability on **every** message. A game that asks for something it is
not allowed gets a polite `unavailable` answer; nothing else happens.

| Capability | Unlocks |
|---|---|
| `LIFECYCLE` | Lifecycle events are recorded for analytics (always accepted; recorded only with this capability) |
| `ADS_INTERSTITIAL` | `requestAd("interstitial")` |
| `ADS_REWARDED` | `requestAd("rewarded")` |
| `PROGRESS` | `saveProgress` / `loadProgress` |

### Where progress is stored

- Logged-in player with a confirmed email: through the API (`GET` and `PUT /v1/me/progress/{slug}`), so it
  follows the account. See [../backend/api-design.md](../backend/api-design.md).
- Anyone else: nothing is stored. The request is refused, so `saveProgress` gives `false` and
  `loadProgress` gives `null`; a game must treat saved progress as optional
  ([FE-0026](./decisions/FE-0026-account-library-sync-and-saved-progress.md)).
- The player controller asks the page: `PlayerControllerCallbacks.onProgressSave(data)` (resolves `true`
  when saved) and `onProgressLoad()` (resolves the value or `null`). A missing handler, or one that
  rejects, answers the refusal; a load that fails answers `null`. `GamePagePlayer` passes the handlers only
  for a logged-in player with a confirmed email.

### Integration guides

The SDK package ships a guide and a working example for: Unity WebGL (a `.jslib` bridge), Phaser, vanilla
JavaScript, HTML5 Canvas, and external iframe games whose developer agrees to add the script. Each example
is a real small game used as a test fixture.

Built in P2-FE-12 ([FE-0019](./decisions/FE-0019-example-games-and-their-browser-check.md)): the guide is
`packages/game-sdk/README.md` (a test checks it names every call). The examples are one game, Star Catcher,
in plain JavaScript / HTML5 Canvas and in Phaser 4, each with and without the SDK, plus the Unity bridge
(`ZappyoSdk.jslib` and `ZappyoSdk.cs`). The package build writes each as a complete build to
`dist/examples/`; the fixtures `example-canvas-sdk.zip`, `example-canvas-plain.zip`,
`example-phaser-sdk.zip` and `example-phaser-plain.zip` are those builds. A browser test runs all four inside
the real player controller (`apps/web/tests/player/sdk-examples.spec.ts`). Two rules the examples show:
call `initialize()` before the page's `load` event (otherwise the player treats the game as one without
the SDK; it waits only half a second after `load` for a hello that is still on its way), and in Phaser set `autoFocus: false` (a frame may not take the focus by itself).

## 10. The `postMessage` protocol

### Envelope

Every message, in both directions, has this shape:

```json
{
  "channel": "zappyo",
  "version": 1,
  "direction": "game-to-host",
  "type": "game_ready",
  "sessionId": "b3c1…",
  "requestId": "optional, for request/response pairs",
  "payload": {}
}
```

| Field | Rule |
|---|---|
| `channel` | Always `"zappyo"`. Anything else is ignored silently. |
| `version` | Protocol version, a whole number. Starts at 1. |
| `direction` | `"game-to-host"` or `"host-to-game"`. |
| `type` | snake_case name from the list below. Unknown types are ignored and logged at debug level. |
| `sessionId` | The play session id, given by the host in the handshake. Required on everything after the handshake. |
| `requestId` | Set by the sender when it expects an answer. The answer repeats it. |
| `payload` | An object. Its shape is defined per type by a Zod schema. |

Message schemas live in `packages/game-sdk/src/messages.ts` and are imported by both sides (built in
P2-FE-01 on `zod/mini`, [decision FE-0015](./decisions/FE-0015-sdk-messages-on-zod-mini.md)). Details the
code fixes:

- A whole message is at most 32 KiB as UTF-8 JSON (`MAX_MESSAGE_BYTES`); it is measured before it is
  parsed. Saved progress is at most 16 KiB (`MAX_PROGRESS_BYTES`); a `fatal_error` text at most 500
  characters.
- `sessionId` and `requestId` are 8 to 64 letters, digits, `_` or `-`.
- `requestId` is required on `ad_request`, `progress_save`, `progress_load` and their answers.
- Unknown fields in a payload are dropped, not refused, so a newer SDK can add an optional field without
  breaking an older host. `host_init` lists capabilities as plain strings; the SDK keeps those it knows.
- `parseMessage(data, direction)` never throws. It drops a message with a reason code: `not-zappyo`,
  `too-large`, `bad-envelope`, `unsupported-version`, `unknown-type`, `wrong-direction` (the envelope or the
  type goes the other way), `missing-session-id`, `missing-request-id`, `bad-payload`. That covers checks 3,
  4 and 6 below and the presence of the session id; the host does the rest.
- `createMessage(type, payload, ids)` builds a message and checks it with the same schema, so neither side
  sends what the other would drop.
- `requiredCapability(message)` gives the capability a message needs: `ADS_INTERSTITIAL` or `ADS_REWARDED`
  by `adType`, `PROGRESS` for saving and loading, none for the rest.

### Handshake

1. The player creates the iframe, then a random **play session id** (not related to any login) as it starts
   listening to it: a new one for every load of the frame, so Retry and Restart start a new session.
2. The game calls `GameSDK.initialize()`. The SDK sends `sdk_hello` to `window.parent`. It carries the SDK
   version and nothing sensitive.
3. The host checks the message (see below) and answers `host_init` **to the exact game origin**, with the
   session id (in the envelope), the capabilities and the protocol version it will speak.
4. The SDK accepts `host_init` only from `window.parent`, with a protocol version it speaks. It remembers
   that origin as the host and sends every later message only to that origin. It accepts later messages
   only from `window.parent`, from that origin and with that session id; an answer counts only for the
   open request with its id and of the right type.

If the SDK gets no `host_init` within a short time, it concludes it is not running inside Zappyo and
switches to no-op mode.

### Message types (version 1)

| Type | Direction | Payload | Answer |
|---|---|---|---|
| `sdk_hello` | game → host | `sdkVersion` | `host_init` |
| `host_init` | host → game | `capabilities`, `protocolVersion` (the session id is the envelope's `sessionId`) | — |
| `loading_progress` | game → host | `percent` (0–100) | — |
| `game_ready` | game → host | — | — |
| `game_started` | game → host | — | — |
| `game_paused` | game → host | — | — |
| `game_resumed` | game → host | — | — |
| `game_over` | game → host | optional `score` (number) | — |
| `ad_request` | game → host | `adType`: `interstitial` or `rewarded` | `ad_result` |
| `ad_result` | host → game | `status`: `shown`, `skipped`, `unavailable`; `rewarded` (boolean) | — |
| `progress_save` | game → host | `data` (JSON, size-limited) | `progress_saved` |
| `progress_saved` | host → game | `ok` (boolean) | — |
| `progress_load` | game → host | — | `progress_loaded` |
| `progress_loaded` | host → game | `data` or `null` | — |
| `host_pause` / `host_resume` | host → game | `reason`: `ad`, `visibility`, `user` | — |
| `host_mute` | host → game | `muted` (boolean) | — |
| `fatal_error` | game → host | `message` (short text, shown nowhere, only logged) | — |

### Checks the host runs on every incoming message

A message is dropped unless **all** are true:

1. `event.origin` equals the origin of the frame's `src` (`https://{gameKey}.<GAME_DOMAIN>`, the preview host,
   `http` locally, or the origin of the allowed external URL).
2. `event.source` is the `contentWindow` of **our** iframe.
3. The data is an object with `channel: "zappyo"` and passes the envelope schema.
4. `version` is one the host supports.
5. `sessionId` matches the current play session (except `sdk_hello`).
6. The `payload` passes the schema for its `type`.
7. The game has the capability the `type` needs.
8. The message is within the rate limit for its type (for example at most a few progress saves per minute).

Dropped messages never throw and never change the player state.

The host side is `createHostMessenger` in `packages/game-adapters/src/messaging/` (built in P2-FE-05), one
per frame load. Details the code fixes:

- The order is 1, 2, then `parseMessage` (3, 4, 6), then 5, then 8, then 7. The rate limit comes before
  the capability, so a game cannot draw unlimited refusals.
- Between 8 and 7, a request is dropped when its `requestId` is already open (`duplicate-request`) or when
  8 requests are open (`too-many-requests`, `MAX_OPEN_REQUESTS`).
- The player answers `progress_save` and `progress_load` with the page's handlers (P3-FE-16) and
  `ad_request` with the page's ad break host (below); without a handler it refuses the request:
  `HostMessenger.refuse(type, requestId)` answers one open request with its `REFUSED_ANSWERS` entry, once.
- A request the game has no capability for is dropped **and** answered at once with a refusal
  (`REFUSED_ANSWERS`): `ad_result` `unavailable` and not rewarded, `progress_saved` `ok: false`,
  `progress_loaded` `null`. Other drops get no answer, so the SDK needs its own time limit on every request.
- Rate limits per type (`MESSAGE_RATE_LIMITS`, a sliding window, a new counter per frame load): per minute
  3 `sdk_hello`, 5 `game_ready`, 3 `fatal_error`, 6 each of `ad_request`, `progress_save` and
  `progress_load`, 30 each of `game_started`, `game_paused`, `game_resumed` and `game_over`; 20
  `loading_progress` per second.
- Every drop is reported with a reason code (`HostDropReason`: the `parseMessage` codes and
  `wrong-origin`, `wrong-source`, `wrong-session`, `rate-limited`, `missing-capability`,
  `duplicate-request`, `too-many-requests`) for the admin preview's debug log.
- The host posts only with the game's exact origin as the target, never `*`; the messenger refuses to
  start with anything that is not an exact `http(s)` origin. An answer is sent once, only to an open
  request of the same type.

### Ad messages (as built, P5-FE-08)

The player controller answers `ad_request` through the page's `adBreaks` callback, an `AdBreakHost` made
with `createAdBreakHost` (`packages/game-adapters/src/ads/`; the decision is ads-and-consent.md section 5):

- `adType` `interstitial` is the format `INTERSTITIAL`, `rewarded` is `REWARDED`, at the moment `mid-game`.
- Answered `ad_result` `unavailable` at once, with no pause, when the page gives no host, the game is not
  `playing`, a break already runs, or the host's `decide` says no (or throws).
- Otherwise: `host_pause` with `reason: 'ad'`; `view.adBreak` holds the request while the break runs, so the
  page draws its ad over the stage; the host runs the break; then `host_resume` with `reason: 'ad'` and
  `ad_result` with the host's answer. `rewarded` is `true` only for a `shown` result the provider rewarded.
- Always one answer: a host that rejects or throws answers `unavailable`, and the guard
  `AD_BREAK_GUARD_MS` (110 s, longer than the ad registry's 90 s limit and shorter than the SDK's 120 s
  `AD_TIMEOUT_MS`) ends a break that never does. A late answer after the guard is ignored.
- While a break runs, hiding or showing the page sends no visibility pause or resume. If the page is hidden
  when the break ends, the game stays paused and the visibility resume follows when the page is shown.
- Leaving the page during a break ends it without sending anything more.
- On the website the page draws the break through `GamePlayerStage`'s `overlay` prop: inside the game's box,
  after the state screen, so it covers the game and shows in fullscreen. When the state changes (the
  pre-game `advert`), an overlay element marked `data-player-overlay-focus` takes the focus before the
  screen's own control (ads-and-consent.md section 5).

### What the host never sends

Cookies, session ids of logged-in players, CSRF tokens, user ids, names, emails, API URLs, admin
information. The play session id is random, lives only for one play, and identifies nobody.

### Versioning

- Adding a new optional field or a new message type does not change the version.
- A breaking change raises `version`. The host supports the current and the previous version for a
  published period, so games built with an older SDK keep working.
- Old SDK versions are listed in the SDK README with their end date.

## 11. Games without the SDK

Nothing is required from a game. Without the SDK:

| Feature | Behaviour |
|---|---|
| Loading | Indeterminate progress bar. The iframe `load` event ends the loading state, half a second later: the player waits that long for an SDK hello still on its way ([FE-0022](./decisions/FE-0022-wait-for-a-late-sdk-hello-after-load.md)). A game whose SDK says hello only after that wait is shown then. |
| Timeout | Still works: if `load` does not arrive in time, the timeout state shows. |
| Fullscreen, restart, favorites, votes, report | Work, because the host does them. |
| In-game ads | None. Only the ad slots around the player. |
| Lifecycle analytics | Only what the host can see: play click, load start, load success or failure, session length measured by the host. |
| Cloud saves | None. The game can still save on the device in its own storage. |

## 12. Hooks into the rest of the site

The website wrapper (`apps/web/features/player`) connects player events to features. Recently played came with
P3-FE-11, votes and favorites with Phase 3, the report dialog with Phase 6 and analytics with Phase 7.

| Player event | What the site does |
|---|---|
| `onPlayClick` | Analytics: `game_play_click` |
| `onLoadStart` (Play, Retry, Restart) | Analytics: `game_launch_attempt` with the build and the adapter |
| `onReady` | Adds the game to **recently played**; analytics: `game_load_success` with `loadMs` and the signal (`SDK_READY` when the SDK said `game_ready`, `FRAME_LOAD` when the frame's load event and grace period decided; the `ready` event carries `signal: 'sdk-ready' \| 'frame-load'` since Phase 7) |
| `onError`, `onTimeout` | Analytics: `game_load_failure` (`TIMEOUT`, `FRAME_FAILED`, `GAME_ERROR`) — an error while playing is not a failed load; offers "Report a problem" with the reason pre-selected ("Game not loading") |
| `onSessionEnd` (navigation, restart, error) | Analytics: `game_session_end` with whole seconds since the last `ready`. A hidden page pauses the game (`host_pause`, `reason: 'visibility'`) and does not end the session; a tab closed while the game plays sends its session on `pagehide` with the beacon (P7-FE-03) |
| `onMessage` `game_started`, `game_over` | Analytics: relayed only for a game with the SDK's `LIFECYCLE` capability |
| `unsupported` | Nothing: it is not a failure |
| The player is drawn | Analytics: `game_player_load` |
| Favorite button | Toggles the game in **favorites** (device or account); analytics: `favorite_added` / `favorite_removed` |
| Like / dislike | Sends the visitor's vote through the API (the API counts `rating_set`) |
| Report | Opens the report dialog with the reasons from the spec: game not loading, broken controls, inappropriate content, copyright concern, misleading content, advertising concern, other (the API counts `game_report_submitted`) |

As built (Phase 7, [FE-0031](./decisions/FE-0031-analytics-client-page-markers-and-public-ids.md)): only the
public game page's player sends analytics (`GamePagePlayer` with `usePlayerAnalytics`, mapping in
`apps/web/features/analytics/lib/player-analytics.ts`); the admin and submission previews use the same player
and send nothing. The analytics adapter names (`ANALYTICS_GAME_ADAPTERS`) repeat `AdapterName`; a unit test
keeps the two lists equal. An answer cached before the API gave the game's `id` sends no game events.

Analytics events and their names are defined in [../backend/analytics.md](../backend/analytics.md).

## 13. The admin preview

- The admin panel uses the same player core to preview a build that is not published.
- Preview builds are private. The admin panel asks the backend for a short-lived preview URL on the game
  domain; the public website can never build such a URL.
- The preview runs in the same sandbox as public play, so an admin session is never exposed to an
  untrusted game. Details: [../adminpanel/README.md](../adminpanel/README.md) and
  [../backend/game-pipeline.md](../backend/game-pipeline.md).

As built (P2-FE-14, [FE-0021](./decisions/FE-0021-admin-preview-source-and-debug-log.md)):

- The admin panel gives the player `previewSource`, the address from `POST …/preview-token`:
  `{protocol}://preview-{gameKey}.{GAME_DOMAIN}/{token}/{buildId}/{entryPoint}`. The player accepts only this
  build's entry page on this game's preview host (no user name, query or fragment; a token of URL-safe
  characters), adds the runtime parameters and keeps the sandbox and `allow` list of public play. Anything
  else is the problem `invalid-preview-source`; an external game has no preview (`not-hosted`).
- Messages are accepted only from the preview host's origin.
- A refreshed address (the token lasts 15 minutes) is passed as a new `previewSource`: used at once while no
  game runs, otherwise from the next frame (Restart or Retry), so a running game is never reloaded.
- `usePlayerDebugLog` gives the player's `onEvent`, `onMessage`, `onDrop` and `onProblem` and keeps the last
  200 lines (time, source: player, game or dropped, and text such as `Ready after 1.2 s → playing` or
  `wrong-origin (sdk_hello)`); `PlayerDebugLogList` draws them as a list.

## 14. Engines verified

An engine is "verified" only after a **real** build of it was uploaded, published and played in an
automated browser test. Update this table when a test is added. Until then the honest status is "not yet".

| Engine or type | Adapter | Verified with a real build? | Test |
|---|---|---|---|
| HTML5 Canvas / plain JavaScript | `hosted-html5` | Yes (2026-12-12) | `tests/e2e/real-builds/game-page.spec.ts` (P2-FE-15): `example-canvas-sdk.zip` and `example-canvas-plain.zip` uploaded, processed, published and played on the real game page from the game host, on desktop and phone Chromium, Firefox and WebKit |
| Phaser | `hosted-html5` | Yes (2026-12-12) | `tests/e2e/real-builds/game-page.spec.ts` (P2-FE-15): `example-phaser-sdk.zip` uploaded, processed, published and played the same way |
| Unity WebGL, Brotli | `unity-webgl` | Yes (2026-12-15) | `tests/e2e/real-builds/` (open-source sample, decision 0023): a Unity 6 WebGL 2 build with Brotli files (`JohannesDeml/UnityWebGL-LoadingTest`, MIT), previewed in the admin panel and played on the game page: its page marks loading finished once `createUnityInstance` has started, and its three Brotli files come from the game host with `Content-Encoding: br`. Desktop Chromium and WebKit and Phone Chromium and WebKit; headless Desktop Firefox has no WebGL, where the test checks the player's "does not support WebGL 2" message; passed in CI on 2026-12-15 |
| Unity WebGL, Gzip and uncompressed | `unity-webgl` | Yes, re-packed (2026-12-15) | `tests/e2e/real-builds/` (decision 0023): the Brotli sample's files re-packed as `.gz` and with no compression (not Unity exports), previewed in the admin panel and played on the game page until `createUnityInstance` has started, each file served with the right `Content-Encoding` (or none), in Desktop Chromium and WebKit and Phone Chromium and WebKit; headless Firefox gets the "WebGL 2" message |
| Unity WebGL, decompression fallback (`.unityweb`) | `unity-webgl` | Not verified (no build) | The owner chose to launch with the tested open-source samples (2026-12-19, [decision 0038](../decisions/0038-owner-launch-answers.md) point 14; decision 0031 section 4: the site launches without it). No open-source build exists and one cannot be re-packed (its loader carries Unity's decompressor); a build the owner sends later is tested like the Brotli one (P8-FE-06). The Unity bridge (`packages/game-sdk/examples/unity/`) is not verified either: it needs a build made with it |
| External iframe | `external-iframe` | Loads (2026-12-14) | Scenario 15 (`tests/e2e/scenarios/15-…`, CI only, decision 0022): a published MarketJS demo game's page loads in our frame on the game page, with the trusted-domain CSP, in the five browser projects. The game's own script does not start its canvas inside our frame (its site's choice), so the game itself is not shown playing |
| Construct | `hosted-html5` | Not verified (no build) | The owner chose to launch with the tested open-source samples (2026-12-19, decision 0038 point 14; decision 0031 section 4: the site launches without it); no open-source Construct export exists (decision 0023). A build the owner sends later is tested like the others (P8-FE-06) |
| Godot | `hosted-html5` | Yes (2026-12-14) | `tests/e2e/real-builds/` (open-source sample, decision 0023): the official Godot "Pong" demo, exported by the Godot 4.8 editor, previewed in the admin panel and played on the game page in Desktop Chromium and WebKit and Phone Chromium and WebKit; headless Desktop Firefox has no WebGL (sandbox and CI), where the test checks the player's message; passed in CI on 2026-12-14 |
| PlayCanvas | `hosted-html5` | Yes (2026-12-14) | `tests/e2e/real-builds/` (open-source sample, decision 0023): `sample-playcanvas-orbs.zip`, our game on the PlayCanvas engine, previewed in the admin panel and played on the game page in Desktop Chromium and WebKit and Phone Chromium and WebKit; headless Desktop Firefox has no WebGL (sandbox and CI), where the test checks the player's message; passed in CI on 2026-12-14 |
| Three.js | `hosted-html5` | Yes (2026-12-14) | `tests/e2e/real-builds/` (open-source sample, decision 0023): `sample-threejs-cubes.zip`, our game on Three.js, previewed in the admin panel and played on the game page in Desktop Chromium and WebKit and Phone Chromium and WebKit; headless Desktop Firefox has no WebGL (sandbox and CI), where the test checks the player's message; passed in CI on 2026-12-14 |

The site launches without the two "Not verified" rows (decision 0031 section 4, decision 0038 point 14). `/submit-game` says so where
it lists the technologies: Construct "not yet verified with a real build", Unity WebGL with "the
decompression fallback is not yet verified" (`NOT_YET_VERIFIED` in
`apps/web/features/submissions/lib/submission-labels.ts`, P8-FE-06).

## 15. Testing the player

See [testing.md](./testing.md). In short: the state machine, the checks, the frame builder and the message
validator are unit-tested without a browser; each adapter is tested in Playwright with a **real** build of
its engine. An engine is marked "verified" only after a real build of it has run in that test.
