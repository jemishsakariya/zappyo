# Phase 2 — Universal Game Management · Frontend

| | |
|---|---|
| **Status** | Done, with exceptions accepted by the owner (2026-12-19, [decision 0038](../../decisions/0038-owner-launch-answers.md) point 14): Construct, Unity's decompression fallback and the Unity bridge are not verified, because no build exists; every other engine plays in the browser tests with a real build |
| **Area** | Frontend |
| **Depends on** | Frontend Phase 1 done. Backend Phase 2: playable game data for a published game, and game files served on the game domain with correct headers. Real game builds from the owner. |
| **Last updated** | 2026-12-19 |

## Goal

At the end of this plan the game player exists as a shared package: a tested state machine, adapters for
hosted HTML5, Unity WebGL, external iframe and custom games, the host side of the message protocol, and
Game SDK v1. A minimal game page on the public site proves that **real** HTML5, Phaser and Unity WebGL
builds, uploaded through the admin panel, load and play in a sandboxed iframe on the game domain. The admin
panel can reuse the same player for build preview.

## Read first

- [../game-player.md](../game-player.md) — all of it
- [../security.md](../security.md) (sections 2 and 3)
- [../ui-ux-design-system.md](../ui-ux-design-system.md) (section 7.4, the game page components)
- [../testing.md](../testing.md)
- [../../backend/game-pipeline.md](../../backend/game-pipeline.md)
- Decision [FE-0004](../decisions/FE-0004-game-loads-on-play-in-a-sandboxed-iframe.md) and root decision
  [0016](../../decisions/0016-game-hosts-under-play-zappyo-games.md)

## In scope / Out of scope

- **In:** `packages/game-adapters` (state machine, checks, frame builder, messaging, adapters, registry,
  React player core), `packages/game-sdk` v1 with examples, a minimal `/games/{slug}` page, support for the
  admin preview, real-build verification tests.
- **Out:** the full game page content, votes, favorites, related games (Phase 3); in-game ads (Phase 5 —
  `requestAd` answers `unavailable` until then); analytics events (Phase 7 — the player already emits its
  events); cloud save through the API for logged-in players (Phase 3, with accounts).

## Steps

### Protocol

- [x] **P2-FE-01 — Message envelope and schemas** — Built (2026-12-06)
  - **Do:** Create `@zappyo/game-sdk`. Write `messages.ts`: the envelope schema, one Zod schema per message
    type of protocol version 1, the capability list, and the map from message type to required capability.
  - **Where:** `packages/game-sdk/src/messages.ts`.
  - **Depends on:** none.
  - **Done when:** both the host and the SDK can import one definition of every message.
  - **Tests:** unit — a valid example of every type passes; wrong channel, wrong version, missing session
    id, extra-large payload and unknown type fail; every type that needs a capability has one mapped.
  - **Built (2026-12-06):** `@zappyo/game-sdk` (`packages/game-sdk/`) is a bottom package: it imports only
    `zod/mini`, which ships inside the SDK script ([FE-0015](../decisions/FE-0015-sdk-messages-on-zod-mini.md)).
    `messages.ts` holds the envelope (`channel: 'zappyo'`, `version`, `direction`, `type`, optional
    `sessionId` and `requestId`, `payload`), one schema per message type of version 1 (18 types, each with
    its direction), `SDK_CAPABILITIES`, `REQUEST_ANSWERS` (each request and its answer), `LIFECYCLE_TYPES`
    and the limits (`MAX_MESSAGE_BYTES` 32 KB, `MAX_PROGRESS_BYTES` 16 KB, measured in UTF-8 bytes).
    `parseMessage(data, direction)` never throws: it returns the checked message or the first reason it was
    dropped (`not-zappyo`, `too-large`, `bad-envelope`, `unsupported-version`, `unknown-type`,
    `wrong-direction`, `missing-session-id`, `missing-request-id`, `bad-payload`). `createMessage` builds a
    message and checks it with the same schema, so neither side sends what the other would drop.
    `requiredCapability` maps `ad_request` to `ADS_REWARDED` or `ADS_INTERSTITIAL` by its ad type and the
    progress requests to `PROGRESS`; lifecycle messages need none. `knownCapabilities` skips capabilities
    this SDK does not know, so a newer host does not break an older SDK. Unknown payload fields are
    removed, not refused, for the same reason. The `host_init` session id travels in the envelope, not the
    payload (game-player.md section 10). The package compiles with the `DOM` library, as it runs in
    browsers (added after the first CI run failed to build it: `TextEncoder` was unknown).
  - **Tests (built):** `messages.test.ts`, 83 unit tests: a valid example of every type passes in its own
    direction; a message sent the wrong way (by its type or by its envelope) fails; wrong channel,
    non-object data, unsupported and non-integer versions, unknown types (including names of object
    properties such as `toString`), unsafe or short ids, missing session and request ids, a message
    over 32 KB and progress over 16 KB (in bytes, with three-byte characters) fail with their reason; every
    payload rule has a failing case; `createMessage` output always passes `parseMessage` and invalid input
    throws; every request maps to an answer in the other direction; every gated type has a capability.
    `messages.ts` has a 100% line and branch floor. Mutation check: 20 of 20 changes caught (a refine on
    the score that Zod 4 already enforces was removed as dead code).

### Player core

- [x] **P2-FE-02 — Player state machine** — Built (2026-12-06)
  - **Do:** Create `@zappyo/game-adapters`. Write the state machine as plain code: states and transitions
    from [../game-player.md](../game-player.md), the retry limit, the loading timeout, and the events it
    emits.
  - **Where:** `packages/game-adapters/src/player/player-machine.ts`.
  - **Depends on:** none.
  - **Done when:** every transition in the diagram is possible and no other is.
  - **Tests:** unit — each transition; invalid transitions are ignored; timeout fires after the configured
    seconds (fake timers); retry stops after three tries; restart from `playing` returns to `loading`;
    events fire once per transition.
  - **Built (2026-12-06):** `@zappyo/game-adapters` (`packages/game-adapters/`, compiled for the browser
    with the `DOM` library; it imports nothing yet). `createPlayerMachine({ loadingTimeoutSeconds,
    maxRetries?, clock? })` returns `getSnapshot`, `send`, `subscribe` and `dispose`, all usable alone
    (ready for `useSyncExternalStore`). `PLAYER_TRANSITIONS` is the diagram as data; an input the current
    state has no arrow for is ignored. The snapshot holds the state, the load count, the retries left and
    the reason (the check's reason code in `unsupported`, `frame-failed` or `game-error` in `error`), and
    is a new object only after a move. Each move emits one event (`play-click`, `unsupported`,
    `rotate-needed`, `rotated`, `load-start`, `ready` with the load time, `timeout`, `error` with its
    reason and whether it happened while loading or playing); leaving `playing` emits `session-end` with
    the session length first. The timeout is the machine's own timer, from `loadingTimeoutSeconds`. Retry
    works 3 times in a row and the count starts again once the game is ready; Restart uses none. An input
    sent by a listener waits until every listener has heard the current move, a listener that throws does
    not stop the others (its error is re-thrown in a microtask), and `dispose` ends a running session
    (`session-end` with cause `leave`), stops the timer and ignores everything after. Game-player.md
    section 3 lists these rules.
  - **Tests (built):** `player-machine.test.ts`, 105 unit tests: the table has exactly the diagram's
    arrows and none out of `unsupported`; every input in every state either moves along its arrow or
    changes nothing and emits nothing; a whole visit emits the expected events in order; the timeout fires
    at the configured second and not a millisecond before (manual clock, and fake timers for the default
    clock), stops on ready and on failure, and restarts in full on every load; Retry works three times,
    counts timeouts and errors together, comes back after ready and is never used by Restart; restart from
    `playing` returns to `loading`; listener order, a throwing listener, a throwing clock, unsubscribing,
    disposing (also from inside a listener), forged input types and bad options. `player-machine.ts` has a
    100% line and branch floor. Mutation check: 29 of 29 changes caught (three redundant guards found by
    an earlier run were removed).

- [x] **P2-FE-03 — Pre-load checks** — Built (2026-12-06)
  - **Do:** Write the device, keyboard, WebGL / WebGL 2, WebAssembly, orientation and online checks as
    functions that take an environment object and return a result with a reason code.
  - **Where:** `packages/game-adapters/src/checks/`.
  - **Depends on:** none.
  - **Done when:** the player can explain, before loading, why a game cannot run.
  - **Tests:** unit — desktop-only game on a phone; keyboard required without a keyboard; no WebGL; no
    WebGL 2 for Unity; portrait phone for a landscape game returns `rotate`; offline; a supported case
    passes.
  - **Plan change (P2-FE-02):** the state machine's `CHECKS_FAILED` input takes the reason as a plain
    string. Export the checks' reason codes as a union and narrow `PlayerInput` and `PlayerSnapshot.reason`
    to it here. (Done: both use `UnsupportedReason`.)
  - **Built (2026-12-06):** `packages/game-adapters/src/checks/`. `checks.ts` has one function per check,
    each taking the game's `GameRequirements` (engine, supported devices, keyboard, WebGL, orientation) and
    a `BrowserEnvironment`, and answering `pass`, `unsupported` with a reason code (`UNSUPPORTED_REASONS`:
    `device-not-supported`, `needs-keyboard`, `no-webgl`, `no-webgl2`, `no-webassembly`, `offline`) or
    `rotate`. `runChecks` runs them in the order of `GAME_CHECKS` and returns the first that does not pass:
    what cannot change on this device first, then being online, then the way the phone is held. Unity
    always needs WebGL 2 and Unity and Godot always need WebAssembly, whatever the game's flags say; other
    games need any WebGL only when `requiresWebGL`. Only a phone is asked to rotate. Being offline is
    `unsupported` with `offline`, not `error`: the state diagram has no arrow from `checking` to `error`,
    and section 7 counts a failed check as unsupported, not as a load failure (game-player.md section 7 now
    says so). `environment.ts` has `detectEnvironment(window)`: a device with only coarse pointers is a
    phone or a tablet by the shorter side of its screen (600 CSS pixels and up is a tablet), any fine
    pointer makes it a desktop, and only a desktop is taken to have a keyboard; WebGL is tried on a canvas
    that is never added to the page, WebGL 2 first, and the context is freed at once. The package now
    imports types from `@zappyo/validation` (the folder-structure graph has the arrow).
  - **Tests (built):** `checks.test.ts` and `environment.test.ts`, 26 unit tests: a supported game passes on
    a desktop and a phone, and Unity passes with WebGL 2; desktop-only on a phone and a tablet; a keyboard
    required without one; no WebGL, WebGL 1 enough for a WebGL game; Unity without WebGL 2 even when its
    flag is off; WebAssembly for every engine; offline; a portrait phone for a landscape game and the
    reverse return `rotate`, a tablet and a desktop window do not; the order of the checks; and
    `detectEnvironment` with fake windows (desktop, phone, tablet, the 600-pixel line, touch screen with a
    trackpad, each WebGL level, a browser that throws, a context that cannot be freed, no WebAssembly,
    offline). `src/checks/` has a 100% line and branch floor. Mutation check: 26 of 26 changes caught.

- [x] **P2-FE-04 — Frame builder** — Built (2026-12-06)
  - **Do:** Write the function that turns a playable game into a `FrameSpec`: URL
    (`{GAME_DOMAIN_PROTOCOL}://{gameKey}.{GAME_DOMAIN}/{buildId}/<entryPoint>`; `https` and
    `play.zappyo.games` in production, `http` and `games.localhost:8080` locally), sandbox tokens, `allow` list from the
    game's permissions, title and referrer policy. Refuse to build when the game domain is missing or when
    the result would be on the website's own origin. Add the game domain (`{protocol}://*.{GAME_DOMAIN}`)
    to the CSP `frame-src` in `apps/web/proxy.ts`, which is `'none'` until then (P1-FE-10).
  - **Where:** `packages/game-adapters/src/frame/`, `apps/web/proxy.ts`.
  - **Depends on:** none.
  - **Done when:** the iframe attributes for any game come from one tested function.
  - **Tests:** unit — exact URL for a sample game; entry points in sub-folders; forbidden sandbox tokens
    never appear, whatever the input; each permission adds exactly its feature; throws without a game
    domain; throws when the host equals the site host.
  - **Built (2026-12-06):** `packages/game-adapters/src/frame/frame-builder.ts`. `buildFrameSpec(game,
    hosting)` returns `src`, `title` ("{title} game"), `sandbox`, `allow` and `referrerPolicy`
    (`strict-origin-when-cross-origin`) from a `FrameGame` (title, game key, build id, entry point,
    orientation, fullscreen allowed, permissions, extra sandbox flags, cross-origin isolation) and a
    `FrameHosting` (`GAME_DOMAIN`, its protocol and the framing page's origin). `buildGameUrl` refuses, with
    a `FrameBuildError` code, a missing or malformed game domain, a game key that does not match
    `GAME_KEY_PATTERN`, a build id that is not a lowercase UUID, an entry point the pipeline would not store
    (empty, `.` or `..` parts, back slashes, control characters; each part is percent-encoded, so `?`, `#`
    and `%` stay in the file name) and a game whose host equals the framing page's host, whatever the port.
    `buildSandbox` gives the three base tokens, `allow-orientation-lock` when the game sets an orientation,
    and only the extras in `GAME_EXTRA_SANDBOX_FLAGS`; anything else in the input is dropped. `buildAllow`
    lists the same features as the game's `Permissions-Policy` header: `fullscreen` when the game allows
    fullscreen, `gamepad` and `autoplay`, each permission's features, and `cross-origin-isolated` when it
    is on. `GAME_KEY_PATTERN` (from the API) and the permission-to-feature map `GAME_PERMISSION_FEATURES`
    with `GAME_BASE_FEATURES` (from the API's header builder) moved to `@zappyo/validation`, so the iframe
    and the header share one definition. The website reads `GAME_DOMAIN` and `GAME_DOMAIN_PROTOCOL`
    (`lib/config.ts`, the same rule as the API) and its CSP `frame-src` is now
    `{protocol}://*.{GAME_DOMAIN}` (`proxy.ts`).
  - **Tests (built):** `frame-builder.test.ts`, 44 unit tests: the exact frame of a sample game in
    production and locally; entry points in sub-folders, with spaces, accents and URL characters; 11 entry
    points that could leave the build folder; a missing, blank or malformed game domain; bad game keys and
    build ids; the framing page's own host on any port; base sandbox tokens; orientation lock; popups and
    forms only when granted; forged sandbox flags and permissions (every forbidden token, a token list in
    one string, unknown names) never reach the attributes; each permission adds exactly its features;
    cross-origin isolation. `src/frame/` has a 100% line and branch floor. Mutation check: 24 of 24 changes
    caught (a redundant empty-path check found by the first run was removed). The website's config tests
    cover the two new variables (missing, upper case, a URL instead of a host, an unknown protocol, a local
    port), and its browser test now checks that `frame-src` allows exactly one source, the game hosts (run
    in Chromium: 4 of 4 passed). The API's header and game-key tests pass unchanged.

- [x] **P2-FE-05 — Host messaging** — Built (2026-12-06)
  - **Do:** Write the host side: the incoming-message validator (origin, source, envelope, session id,
    payload schema, capability, rate limit), the handshake (`sdk_hello` → `host_init`), request/response
    matching by `requestId`, and sending with an exact target origin.
  - **Where:** `packages/game-adapters/src/messaging/`.
  - **Depends on:** P2-FE-01.
  - **Done when:** a message reaches the player only if it passes all eight checks.
  - **Tests:** unit — one test per check that drops the message; a full handshake; `ad_request` without the
    capability is answered `unavailable`; the rate limit drops extra messages; outgoing messages never use
    `*` as the target.
  - **Plan change (P2-FE-01):** `parseMessage` from `@zappyo/game-sdk` already does the envelope, version,
    type, direction, session-id presence, request-id presence and payload checks, in that order, and never
    throws. The host adds what it alone knows: origin, source window, the session id's value, the
    capability (`requiredCapability`) and the rate limit. Send with `createMessage`, so every outgoing
    message passes the game's own check.
  - **Built (2026-12-06):** `packages/game-adapters/src/messaging/`. `createHostMessenger(options)` is one
    messenger per frame load: it listens on the page's window and checks every message in this order:
    origin (exactly the game's origin), source (the frame's own window, read on every message), shape
    (`parseMessage`), session id (except `sdk_hello`), rate limit, a request id that is already open, at
    most `MAX_OPEN_REQUESTS` (8) open requests, capability. A dropped message goes to `onDrop` with its
    reason and nothing else happens; a message that passes goes to `onMessage`. A request the game has no
    capability for is answered at once with `REFUSED_ANSWERS` (`ad_result` `unavailable`, `progress_saved`
    `ok: false`, `progress_loaded` `null`), so the SDK is never left waiting; the rate limit comes first, so
    a game cannot draw unlimited refusals. `sdk_hello` is answered with `host_init` (the session id, the
    game's capabilities and the protocol version) and is also passed to `onMessage`. `answer(type,
    requestId, payload)` answers an open request of that type once; `send` sends `host_pause`,
    `host_resume` and `host_mute`; both build with `createMessage` and post only to the game's exact
    origin, which must be an `http(s)` origin (never `*`). `dispose` stops listening, and nothing is sent
    after it. `createSessionId` makes a random 22-character id. `rate-limiter.ts` holds
    `MESSAGE_RATE_LIMITS` (per type: 3 hellos, 5 `game_ready`, 3 `fatal_error`, 6 of each request and 30 of
    each lifecycle message per minute, 20 progress messages per second) and the sliding-window counter; a
    type with no limit, such as one the host sends, is never allowed.
  - **Tests (built):** 50 unit tests in `src/messaging/`: one test per check that drops the message (and
    nothing reaches the player), the rate limit counted before the capability, a full handshake (answer
    to the exact origin, an empty capability list, a repeated hello), `ad_request`, `progress_save` and
    `progress_load` without their capability answered with the refusal, request answers (once, only with
    the right type, not after `dispose`, not without a frame), duplicate and too many open requests,
    `send` never using `*`, bad origins (`*`, `null`, a path, a bare host, another scheme) and session ids
    refused, a mocked future capability on a message that is not a request, the sliding window, and the
    P2-FE-06 test that the two capability lists are equal. `src/messaging/` has a 100% line and branch
    floor. Mutation check: 33 of 33 changes caught; the first run found two redundant pieces (clearing the
    open requests on `dispose`, an own-property check in the rate limiter), which were removed. The
    `requestId !== undefined` test before a request is kept only for the type checker: `parseMessage`
    already refuses a request without one.

### Adapters

- [x] **P2-FE-06 — Adapter interface, registry and the hosted HTML5 adapter** — Built (2026-12-06)
  - **Do:** Define the `GameAdapter` interface and types. Write the registry (ordered list, first
    `canHandle` wins, engine-to-adapter data map). Write the `hosted-html5` adapter: ready on SDK
    `game_ready`, or on the iframe `load` event when no SDK speaks.
  - **Where:** `packages/game-adapters/src/types.ts`, `registry.ts`, `adapters/hosted-html5.adapter.ts`.
  - **Depends on:** P2-FE-02, P2-FE-04, P2-FE-05.
  - **Done when:** HTML5, Phaser, Construct, Godot, PlayCanvas and Three.js games resolve to this adapter.
  - **Tests:** unit — registry picks the right adapter for each engine and integration method; no adapter
    found is reported; ready is signalled by `load` without the SDK and by `game_ready` with it; progress
    messages reach the callbacks.
  - **Plan change (P2-FE-01):** the capability list exists twice: `SDK_CAPABILITIES` in `@zappyo/game-sdk`
    (which may import no other package) and `SDK_CAPABILITIES` in `@zappyo/validation`. Add a unit test in
    `@zappyo/game-adapters` that the two lists are equal, and add the `game-adapters → validation` arrow to
    the dependency graph in [../../folder-structure.md](../../folder-structure.md). (P2-FE-03 added the
    arrow and the dependency; P2-FE-05 added the test, in `host-messenger.test.ts`.)
  - **Plan change (P2-FE-05):** create one `createHostMessenger` per frame load (a new one, with a new
    session id and rate limit counter, on every `load-start`) and `dispose` it with the frame. The adapter
    sees every message that passed, `sdk_hello` included, through `onMessage`; `game_ready` there means
    ready with the SDK. The adapter answers the game's requests with `answer` (P2-FE-10 decides who shows
    the ad and stores the progress).
  - **Built (2026-12-06):** `src/types.ts` holds `PlayableGame` (the frame's and the checks' fields, the
    integration method, the SDK capabilities and the loading timeout), `GameAdapter`, `FrameElement`,
    `AttachContext`, `AdapterCallbacks` and `AdapterHandle` (game-player.md section 4). `buildFrame` takes
    the `FrameHosting` rather than a play session: the session id belongs to the messenger, which `attach`
    creates. `src/adapters/adapter-names.ts` is the data map: `ADAPTER_BY_METHOD` (`EXTERNAL_URL` →
    `external-iframe`, `CUSTOM` → `custom`) decides first, then `ADAPTER_BY_ENGINE`; `adapterNameFor(game)`
    gives the name and each adapter's `canHandle` compares its own name with it. `src/registry.ts` holds
    `GAME_ADAPTERS` (only `hostedHtml5Adapter` so far) and `resolveAdapter(game, adapters?)`, which returns
    the first adapter that can handle the game or `null`. `hostedHtml5Adapter` runs the shared checks,
    builds the frame with `buildFrameSpec` and attaches with `attachFrame`: one host messenger per frame
    load (origin from the spec's `src`, the game's capabilities), ready on `game_ready` when the game's
    `sdk_hello` came before the frame's `load` event and on `load` otherwise, once; progress only before
    ready; `fatal_error` reported while loading and playing; every accepted message passed on. `detach`
    removes the `load` listener and disposes the messenger. Kept apart from the registry, the name map
    avoids an import cycle between the registry and the adapters.
  - **Tests (built):** 43 unit tests in `src/adapters/` and `src/registry.test.ts`: the adapter for every
    engine and both upload methods, the external and custom methods for every engine, an adapter for every
    engine and method pair; the registry picks the hosted HTML5 adapter for the six engines, returns `null`
    for Unity, external and custom games (their adapters come later) and for an empty list, and takes the
    first match; ready at `load` without the SDK, at `game_ready` with it (before or after `load`), at
    `load` when the hello comes late, once each; the `host_init` answer to the exact origin; progress
    until ready; fatal errors in both states; messages from the origin of a local frame source; drops
    reported and nothing else; no drop listener; the rate limit on the given clock; the game's
    capabilities; `detach`. The capability-list test was done in P2-FE-05. `src/adapters/` and
    `src/registry.ts` have a 100% line and branch floor. Mutation check: 27 of 27 changes caught (the first
    run found that the local-origin test passed with a fixed origin; it now checks the answer's target).
  - **Plan change (P2-FE-06):** the fake page, frame and sample game for adapter tests are in
    `src/adapters/adapter.test-helpers.ts` (not built); reuse them in P2-FE-07 to P2-FE-09.
  - **Changed by P2-FE-15 (2026-12-12):** a hello that arrives within half a second after `load` still
    counts: WebKit delivers it just after `load`
    ([FE-0022](../decisions/FE-0022-wait-for-a-late-sdk-hello-after-load.md)).

- [x] **P2-FE-07 — Unity WebGL adapter** — Built (2026-12-06)
  - **Do:** Write the `unity-webgl` adapter: WebGL 2 and WebAssembly checks, a phone warning for very large
    builds, optional cross-origin-isolated mode from the runtime config.
  - **Where:** `packages/game-adapters/src/adapters/unity-webgl.adapter.ts`.
  - **Depends on:** P2-FE-06.
  - **Done when:** a Unity game resolves to this adapter and its extra checks run.
  - **Tests:** unit — `canHandle` only for Unity; unsupported without WebGL 2; isolated mode adds the right
    `allow` entry.
  - **Plan change (P2-FE-03):** the shared checks already refuse Unity without WebGL 2 or WebAssembly
    (`checkWebGL`, `checkWebAssembly`), so this adapter's `checkSupport` calls `runChecks` and adds only the
    phone warning for large builds. Keep the "unsupported without WebGL 2" test here, through the adapter.
  - **Plan change (P2-FE-06):** `ADAPTER_BY_ENGINE` already sends `UNITY_WEBGL` to `unity-webgl`: compare
    with `adapterNameFor` in `canHandle`, attach with `attachFrame`, and add the adapter to
    `GAME_ADAPTERS` before `hostedHtml5Adapter`. Add `minMemoryMb` (the runtime config's memory hint) to
    `PlayableGame` for the phone warning, and change the registry test that expects no adapter for Unity.
  - **Built (2026-12-06):** `src/adapters/unity-webgl.adapter.ts`. `unityWebglAdapter` handles what
    `adapterNameFor` sends to `unity-webgl` (uploaded Unity builds), runs the shared checks, builds the frame
    with `buildFrameSpec` (cross-origin isolation adds `cross-origin-isolated` to `allow` when the runtime
    config turns it on) and attaches with `attachFrame`. A warning is not a failed check, so the adapter
    interface gained `warnings(game, environment)`, which returns reason codes (`LoadWarning`, only
    `large-build-on-phone` so far) and never stops the game; `hostedHtml5Adapter` returns none. Unity warns
    on a phone when the memory hint (`minMemoryMb`, now in `PlayableGame`) is at least
    `LARGE_UNITY_BUILD_MB` (100). `GAME_ADAPTERS` is now `[unityWebglAdapter, hostedHtml5Adapter]`.
  - **Tests (built):** 8 unit tests in `unity-webgl.adapter.test.ts`: `canHandle` only for uploaded Unity
    builds; unsupported without WebGL 2 (also when `requiresWebGL` is false) and without WebAssembly; the
    warning on a phone only, from 100 MB, not without a memory hint, not on a tablet or desktop; the
    frame from the frame builder; `cross-origin-isolated` only when turned on; the shared attach. The
    registry tests now expect the Unity adapter for both upload methods and in first place; the hosted HTML5
    adapter gives no warnings. Mutation check: 12 of 12 changes caught (the first run found a redundant
    null check, replaced by `?? 0`, and a limit only tested through its own constant).

- [x] **P2-FE-08 — External iframe adapter** — Built (2026-12-06)
  - **Do:** Write the `external-iframe` adapter: uses `externalUrl`, requires HTTPS, expects the origin of
    that URL for messages, shows the error state when the frame is blocked or never loads.
  - **Where:** `packages/game-adapters/src/adapters/external-iframe.adapter.ts`.
  - **Depends on:** P2-FE-06.
  - **Done when:** an authorised external game loads in the same player with the same sandbox.
  - **Tests:** unit — non-HTTPS URL refused; expected origin is the external origin; forbidden sandbox
    tokens still absent.
  - **Plan change (P2-FE-04):** use `buildSandbox` and `buildAllow` for the attributes, so the external game
    gets exactly the same sandbox; only `src` differs. The website's CSP `frame-src` allows only the game
    domain so far: add the allowed external game hosts from the API to it here (frontend/security.md
    section 3), with a test, or the frame is blocked.
  - **Plan change (P2-FE-06):** `PlayableGame` has no `externalUrl` yet and its `buildId` is a string; add
    `externalUrl` and decide how an external game (no build) fits the type, for example a union on
    `integrationMethod`. Give the adapter a `warnings` function (P2-FE-07; none, unless this step finds
    one). `attachFrame` already expects messages from the origin of the frame's `src`, and
    is ready at `load` for a game without the SDK. Register the adapter before `hostedHtml5Adapter` and
    change the registry test that expects no adapter for external games.
  - **Built (2026-12-06):** `PlayableGame` is now a union on `integrationMethod`: `HostedPlayableGame`
    (`ZIP_UPLOAD`, `FOLDER_UPLOAD`, `CUSTOM`; with `buildId` and `entryPoint`) or `ExternalPlayableGame`
    (`EXTERNAL_URL`; with `externalUrl`, no build). The frame builder gained `buildExternalUrl` (refuses,
    with `invalid-external-url`, anything but `https` on the default port without a user name or password,
    and the framing page's own host) and `buildExternalFrameSpec`, which shares `buildSandbox`,
    `buildAllow`, the title and the referrer policy with hosted games, so only `src` differs.
    `externalIframeAdapter` (`src/adapters/external-iframe.adapter.ts`) handles what `adapterNameFor`
    sends to `external-iframe`, runs the shared checks, gives no warnings, attaches with `attachFrame`
    (messages from the external origin) and refuses, with `not-external`, an uploaded build marked with
    the external engine; the hosted adapters refuse an external game with `not-hosted`
    (`buildHostedFrame`). `GAME_ADAPTERS` is now external, Unity, hosted HTML5. A frame the site refuses
    cannot be detected from our page (another origin, and browsers fire `load` on a blocked frame): the
    API's daily check hides such a game, and a frame that never loads ends in the timeout. **The website's
    `frame-src`** now also allows each trusted external domain and its subdomains over `https`
    ([FE-0016](../decisions/FE-0016-external-frame-hosts-from-public-settings.md)): `GET /v1/settings`
    gives `trustedExternalDomains` (an older answer reads as none), and `proxy.ts` reads it through
    `createTrustedDomainsSource` in `apps/web/lib/external-frame-sources.ts` (once per five minutes, two
    seconds at most, the last list kept when the API fails, none before the first answer), which calls
    `fetchTrustedDomains` in `services/trusted-domains.service.ts` (through `apiRequest`, which gained a
    `baseUrl` option because the proxy is not a server component and cannot use `#api-base-url`); values
    that are not plain domains are left out of the header.
  - **Tests (built):** package — `external-iframe.adapter.test.ts` (7 tests: external games whatever the
    engine, the shared checks and no warnings, the shared attributes, a non-`https` address refused, an
    uploaded build with the external engine refused, messages expected from the external origin and
    answered there, the shared attach); `frame-builder.test.ts` (13 more: an `https` address kept as it is,
    9 refused addresses, the site's own host, the same attributes as a hosted game, forbidden sandbox
    tokens dropped); the registry picks the external adapter whatever the engine; the hosted adapter
    refuses an external game. 100% of lines and branches; mutation check 13 of 13. Website —
    `external-frame-sources.test.ts` and `trusted-domains.service.test.ts` (11 tests: each domain and its
    subdomains; header-breaking values left out; the API address given, no cache and a two-second limit; a
    failing or wrong answer as typed errors; one request per five
    minutes, an empty list cached too, one shared request, the last list kept when the API fails, none
    before the first answer); mutation check 17 of 17 (the first run asked for the empty-list and
    five-minute tests). Validation — the public settings carry the domains, an older answer reads as none.
    API — the settings integration tests (18, run against Docker) show the domains after a save. Browser —
    `security-headers.spec.ts` and `shell.spec.ts` in Chromium, 14 of 14 (the first run found the website's
    data cache holding a settings answer without the field, which is why it now defaults to none).

- [x] **P2-FE-09 — Custom adapter** — Built (2026-12-06)
  - **Do:** Write the `custom` adapter: reads the runtime config (entry path, query parameters, extra
    approved sandbox or allow tokens from a fixed allow-list). It can never add a forbidden token.
  - **Where:** `packages/game-adapters/src/adapters/custom.adapter.ts`.
  - **Depends on:** P2-FE-06.
  - **Done when:** a game with a custom runtime config loads with exactly the configured options.
  - **Tests:** unit — query parameters are encoded; an unknown or forbidden token in the config is
    rejected; checked before the general adapters in the registry.
  - **Plan change (P2-FE-06):** `adapterNameFor` sends the `CUSTOM` method and the `CUSTOM` engine here.
    Add the runtime parameters to `PlayableGame`, register the adapter first in `GAME_ADAPTERS`, and change
    the registry test that expects no adapter for custom games. Give it a `warnings` function (P2-FE-07).
  - **Plan change (P2-FE-08):** a custom game is a `HostedPlayableGame` (it has a build): build its frame
    from `buildHostedFrame` or `buildFrameSpec` and add the query parameters to the `src`.
  - **Built (2026-12-06):** every game has a runtime configuration (the Game configuration tab, game-pipeline.md
    section 13), so its options belong to the shared frame builder, not to this adapter alone:
    `FrameGame` and `HostedPlayableGame` gained `runtimeParameters`, and `buildGameUrl` appends them to the
    entry URL's query string (`URLSearchParams`, so each name and value is encoded) for every hosted game;
    an external game's address is used as saved. The entry point, the sandbox tokens and the browser
    features already came from the runtime configuration through `buildSandbox` and `buildAllow`, which
    keep only the allowlisted values. `customAdapter` (`src/adapters/custom.adapter.ts`) handles what
    `adapterNameFor` sends to `custom` (the `CUSTOM` method, or the `CUSTOM` game type on an upload), runs
    the shared checks, gives no warnings, builds with `buildHostedFrame` and attaches with `attachFrame`.
    `GAME_ADAPTERS` is now custom, external, Unity, hosted HTML5.
  - **Tests (built):** `custom.adapter.test.ts` (5 tests: custom by method or game type and nothing else;
    the shared checks, no warnings; a custom game loads with exactly its entry point, parameters, sandbox
    tokens and features; forged forbidden or unknown tokens and features never reach the attributes; the
    shared attach); `frame-builder.test.ts` (2 more: the parameters as an encoded query string, no query
    string without them); the registry picks the custom adapter by method or game type, also for a Unity
    build with the custom method, and asks it first. 100% of lines and branches; mutation check 8 of 8.


### Player UI

- [x] **P2-FE-10 — The `GamePlayer` React core** — Built (2026-12-06)
  - **Do:** Build the client component that runs the machine and draws the stage for every state: idle
    (artwork, icon, title, big Play button, device line), checking, loading (real or indeterminate
    progress), playing (iframe created here and only here), timeout, error, unsupported, rotate. Add
    fullscreen on the container with the "fill the screen" fallback and orientation lock, Restart, focus
    handling, and cleanup on unmount. Expose the player events as props.
  - **Where:** `packages/game-adapters/src/player/`.
  - **Depends on:** P2-FE-02 to P2-FE-06; `@zappyo/ui` components.
  - **Done when:** the player matches the stage specs in the design system and never leaves an iframe
    behind.
  - **Tests:** component — each state renders its content; no iframe in the DOM before Play; Play creates
    one iframe with the built attributes; Retry and Restart replace it; unmount removes it; buttons have
    accessible names. Playwright (with a fixture) — covered in P2-FE-15.
  - **Plan change (P2-FE-02):**
    - Create one machine per mounted player with `createPlayerMachine`, read it with
      `useSyncExternalStore(machine.subscribe, machine.getSnapshot)`, and call `dispose` on unmount.
    - The iframe exists in `loading` and `playing` (game-player.md section 3: the game must load inside
      it); "created here and only here" above means never before Play. Each `load-start` event replaces it.
    - Send `READY` when the adapter reports ready, `FAILED` with `frame-failed` when the frame cannot load,
      and `FAILED` with `game-error` on the SDK's `fatal_error`.
    - The machine has no arrow for "no adapter found" (section 4, "The registry"). Resolve the adapter
      before Play and show the error screen without starting the machine, or add the arrow to the diagram
      and the machine here, with its test.
    - Create the iframe from `buildFrameSpec`: `src`, `title`, `sandbox`, `allow` and `referrerpolicy`, no
      `loading` and no `allowfullscreen` (game-player.md section 5). A `FrameBuildError` means bad
      configuration or data: show the error state and log its code.
    - Read the browser with `detectEnvironment(window)` and send the result of `runChecks`: `pass` →
      `CHECKS_PASSED`, `unsupported` → `CHECKS_FAILED` with its reason, `rotate` → `ROTATE_NEEDED`; in
      `rotate`, run the checks again when the orientation changes and send `ROTATED`.
    - `offline` is an unsupported reason (P2-FE-03): show "Check your connection" with a Try again button
      that starts a new player from `idle`, as `unsupported` has no way out.
    - The device line on the idle screen comes from the same `GameRequirements` the checks read.
    - The machine ends a play session on restart, on error and on `dispose`. Section 12 also ends one when
      the page is hidden: decide here whether that disposes the player or needs a new input (and a diagram
      change).
  - **Plan change (P2-FE-05):** the host messenger lives as long as one frame: create it with the iframe
    (`gameWindow` reads the iframe's `contentWindow`) and `dispose` it when the iframe is replaced or
    removed. Send `host_pause` and `host_resume` with `reason: 'visibility'` when the page is hidden and
    shown, and answer every open request with `answer`: until ads and saved progress exist, with
    `REFUSED_ANSWERS`.
  - **Plan change (P2-FE-06):** resolve the adapter with `resolveAdapter(game)` before Play (`null` → the
    error screen, without starting the machine), check with `adapter.checkSupport`, build with
    `adapter.buildFrame` and, on each `load-start`, create the iframe, then `adapter.attach` with the frame
    element, the spec and `window`; `detach` the old handle before replacing or removing the frame (this is
    how the messenger above is created and disposed: `handle.messenger`). The callbacks map to the
    machine: `onReady` → `READY`, `onFatalError` → `FAILED` with `game-error`; `onProgress` drives the
    progress bar.
  - **Plan change (P2-FE-08):** `PlayableGame` is a union on `integrationMethod` (hosted or external);
    the player passes it through without looking inside. `buildFrame` can throw `FrameBuildError` with
    `invalid-external-url`, `not-hosted` or `not-external` too: all mean bad data, shown as the error state.
  - **Plan change (P2-FE-07):** show `adapter.warnings(game, environment)` on the idle screen, under the
    device line, worded by the UI (`large-build-on-phone`: "This game is large and may not run well on a
    phone"). A warning never stops Play and is not a check result.
  - **Built (2026-12-06):** in three layers ([FE-0017](../decisions/FE-0017-player-controller-hook-and-stage.md);
    game-player.md section 3, "The player in code"):
    - `createPlayerController` (`player-controller.ts`, no React) resolves the adapter and builds the frame
      once; a failure is a `problem` (`no-adapter` or the `FrameBuildError` code), shown as the error
      screen without Play and reported through `onProblem` (the "log its code" above is the website's,
      P2-FE-13). Play runs `adapter.checkSupport` at once; in `rotate` the checks run again on every resize
      and orientation change. Each frame is followed with `adapter.attach` and released when it is replaced
      or removed; the callbacks map to the machine as planned. Every open request is refused with the
      messenger's new `refuseOpenRequests()`. A hidden page pauses and resumes the game and does not end
      the session (the open question above: neither disposing nor a new input). `start` after `stop`
      makes a new machine, which is how StrictMode's double effects and the offline Try again work.
    - `useGamePlayer` (one controller per mount, `useSyncExternalStore`) returns the view, the actions,
      `canRestart`, `canFullscreen` and fullscreen, so the website's action bar uses the same object;
      `GamePlayerStage` draws one screen per state and the iframe in `loading` and `playing` only, with a
      new key per frame load and the loading screen over it; `GamePlayer` is both in one element.
    - `useFullscreen`: the stage container in the browser's fullscreen, the fixed "fill the screen" mode
      where the API is missing or refused, Esc and a visible "Exit fullscreen" control, an orientation lock
      on phones with the rotate prompt when it is refused, and the game letterboxed in its aspect ratio.
    - `player-copy.ts` holds every word, the device line included. `checking` is never painted (the checks
      run as Play is pressed), so the stage draws it like `loading`. `frame-failed` has no source: a frame
      that cannot load ends in `timeout`.
    - `PlayableGame` gained `aspectRatio`, `iconUrl` and `artworkUrl` for the stage. The package is now a
      React package (React as a peer, jsdom component tests) and uses `@zappyo/ui` and `lucide-react`;
      both apps' Tailwind scan `src/player`.
  - **Tests (built):** `player-controller.test.ts` (26: before Play, problems, checks and rotate, the frame
    and its messages, refused requests, visibility, Restart, stop and start again, start over);
    `player-copy.test.ts` (14); `game-player.test.tsx` (25, jsdom: every state's content, no iframe before
    Play, one iframe with exactly the built attributes, real and indeterminate progress, Retry and Restart
    replace the frame, unmount removes it and ends the session, focus moves only with the visitor,
    StrictMode, the event props, the debug callbacks, the real browser reading); `use-fullscreen.test.tsx`
    (10: the fill mode, the browser's fullscreen, leaving it by the browser or on unmount, the orientation
    lock refused, granted, late or not needed); `game-player.server.test.tsx` (1: server rendering shows
    the idle screen and no iframe); 2 more messenger tests for `refuseOpenRequests`. The controller and the
    copy are at 100% of lines and branches; mutation check 36 of 36. The Playwright tests with real
    builds are P2-FE-15's.

### Game SDK

- [x] **P2-FE-11 — Game SDK v1** — Built (2026-12-06)
  - **Do:** Write the SDK: `initialize`, `loadingProgress`, `gameReady`, `gameStarted`, `gamePaused`,
    `gameResumed`, `gameOver`, `requestAd`, `saveProgress`, `loadProgress`, and `on('pause' | 'resume' |
    'mute')`. Handshake with timeout and no-op mode outside Zappyo. Build it as one small script and as an
    npm package, with no dependencies.
  - **Where:** `packages/game-sdk/src/`.
  - **Depends on:** P2-FE-01.
  - **Done when:** a game can load the script, call `initialize()` and report progress and ready to the
    host.
  - **Tests:** unit — handshake success; no host within the time limit → no-op mode and every call resolves
    safely; `host_init` from a window that is not the parent is ignored; later messages go only to the
    host origin; `requestAd` always resolves; `saveProgress` rejects oversized data. Build check — the
    script stays under its size limit.
  - **Plan change (P2-BE-17):** the build job's `CONFIGURE` stage (`apps/worker/src/game-processing/stages/
    configure.ts`) does not suggest SDK capabilities yet, because the SDK script has no fixed name until
    this step. Once the script's file name is fixed, add a check there that suggests the capabilities when a
    build loads it (only for a game whose admin never saved its runtime configuration), with a test, and
    update game-pipeline.md section 9.
  - **Plan change (P2-BE-19):** a game's documents are served with `script-src 'self' …`
    (`apps/api/src/modules/game-builds/game-document-headers.ts`), so a game cannot load the SDK script
    from another host. Two options:
    - Ship the script inside each build: the developer guide tells developers to copy it in.
    - Serve it from a fixed Zappyo host and add that host to `script-src` in the header builder, with a
      test.
    Choose one here and record it in game-player.md section 9.
  - **Plan change (P2-FE-01):** build every message with `createMessage` and read every message with
    `parseMessage`; filter `host_init` capabilities with `knownCapabilities`. The script bundles
    `zod/mini` ([FE-0015](../decisions/FE-0015-sdk-messages-on-zod-mini.md)), so "no dependencies" means
    none for the game to install. Report the minified and gzipped size of the script in this step and set
    its size limit from it.
  - **Plan change (P2-FE-05):** the host drops a message without answering when it fails a check, is over
    the rate limit (`MESSAGE_RATE_LIMITS`) or repeats an open request id, and accepts at most 8 open
    requests. So every request the SDK sends needs its own time limit, after which it resolves with the
    same answer as a refusal (`unavailable`, `ok: false`, `null`). The session id arrives in `host_init`'s
    envelope; `sdk_hello` is the only message sent without one.
  - **Built (2026-12-06):** ([FE-0018](../decisions/FE-0018-sdk-script-ships-inside-each-build.md);
    game-player.md section 9, "How a game gets the SDK"):
    - `createGameSdk(options?)` in `packages/game-sdk/src/sdk.ts`, exported by the npm package, with every
      call of the step plus `fatalError(message)` (the protocol's `fatal_error`, cut to 500 characters)
      and `gameOver(score?)`. The handshake waits 3 seconds; outside a frame or without an answer it is in
      no-op mode. `host_init` counts only from `window.parent` with a supported protocol version; later
      messages go only to that origin and are read only from the parent, that origin and that session id.
      Requests get a random 16-character id and a time limit (ads 120 s, progress 10 s) and resolve like
      a refusal after it; a missing capability is refused without sending. Progress is clamped to 0–100;
      a score or progress that is not finite is dropped; `saveProgress` rejects with a `RangeError` what
      is not JSON or is over 16 KiB.
    - The script: `src/script.ts` puts one SDK on `window.ZappyoGameSDK`; `scripts/build-sdk-script.mjs`
      bundles it with esbuild 0.28.2 (new in the catalog) into `dist/zappyo-sdk.js`, run by the package
      `build` after `tsc`. Measured: 33,684 bytes minified, 10,807 gzipped (mostly `zod/mini`); the limit
      is 12 KiB gzipped.
    - Delivery (the P2-BE-19 note): the script ships **inside each build**; the game header stays
      `script-src 'self'`.
    - The P2-BE-17 note: the worker's `CONFIGURE` stage suggests `LIFECYCLE` when a build loads the SDK
      (`loadsZappyoSdk`: a `zappyo-sdk.js` file in any folder, or `sdk_hello` in the page or a script),
      only when it creates the runtime configuration; game-pipeline.md section 9 updated.
  - **Tests (built):** `sdk.test.ts` (27: the handshake, once only, `host_init` from another window or of
    another protocol version ignored, no-op mode after the time limit, at once in a top-level page or
    without a parent with every call resolving safely, calls before and during the handshake, every
    message only to the host origin with the session id, values clamped, `requestAd` always resolves (the
    answer, the time limit, a missing capability, an unknown ad type, before `initialize`, answers from
    elsewhere or of the wrong type ignored), saving and loading, oversized or non-JSON data rejected,
    pause, resume and mute and their unsubscribe); `script.test.ts` (3: builds the script into a temporary
    folder, checks the gzipped size limit, runs it in a bare script context: only `window.ZappyoGameSDK`
    is added, once, and a game initialises and reports progress and ready to the host);
    `game-adapters` `sdk-and-host.test.ts` (4: the SDK and the real host messenger through two linked fake
    windows that deliver like a browser: handshake, progress and ready; an ad request and its answer;
    `refuseOpenRequests`; pause and mute); worker `configure.test.ts` (3 new, `loadsZappyoSdk`) and one new
    `configureRuntime` integration test (suggested only when the row is created, never over an admin's
    choice). `sdk.ts` is at 100% of lines and branches (new floor). Mutation check 26 of 28: the two left
    change nothing a game can see (an unknown ad type is still refused by the capability check; a timed-out
    request stays in the open list until a late answer).

- [x] **P2-FE-12 — SDK examples, fixtures and developer guide** — Built (2026-12-06)
  - **Do:** Write a small real game for each of: vanilla JavaScript / HTML5 Canvas, and Phaser, each in a
    version with and without the SDK. Write the Unity WebGL bridge (`.jslib` + C# sample) and a guide for
    external iframe games. Write the SDK README with integration steps. Add the built examples to
    `tests/fixtures` as test builds.
  - **Where:** `packages/game-sdk/examples/`, `packages/game-sdk/README.md`, `tests/fixtures/`.
  - **Depends on:** P2-FE-11.
  - **Done when:** each example runs inside the player, and the guide lets a developer integrate without
    asking us.
  - **Tests:** the examples are the fixtures used by P2-FE-15. A docs check: every public SDK method
    appears in the README.
  - **Plan change (P2-FE-11):** the examples copy `packages/game-sdk/dist/zappyo-sdk.js` into their build
    and load it with `<script src="zappyo-sdk.js">` (the file name the worker looks for); the SDK is
    `window.ZappyoGameSDK`. Games that bundle their code may use `createGameSdk()` from the package
    instead. The README lists every call, `fatalError` and `gameOver(score?)` included, and says how to
    update the file. The Unity `.jslib` bridge calls `window.ZappyoGameSDK`.
  - **Built (2026-12-06):** one small real game, Star Catcher, in four plain-script versions in
    `packages/game-sdk/examples/` (`canvas-sdk`, `canvas-plain`, `phaser-sdk`, `phaser-plain`; the SDK calls
    are marked `SDK:`), the Unity WebGL bridge (`examples/unity/ZappyoSdk.jslib`, plain ES5, and
    `ZappyoSdk.cs`) and the developer guide `packages/game-sdk/README.md` (every call, the features, each
    engine, external iframe games and the rules for a build).
    `scripts/build-examples.mjs` builds each example into `dist/examples/<name>/` with `zappyo-sdk.js` and
    Phaser 4.2.1 (`lib/phaser.min.js`) copied in; it runs in the package build. `tests/fixtures` zips them as
    `example-*.zip`. "Runs inside the player" is checked now, before the game page exists, by
    `apps/web/tests/player/sdk-examples.spec.ts`: a bare page around the real `createPlayerController`
    plays each build from a game host with a policy that forbids inline scripts
    ([FE-0019](../decisions/FE-0019-example-games-and-their-browser-check.md)). The C# file is not compiled
    here (no Unity); the bridge is tested against a stand-in for the Unity runtime.
  - **Tests (built):** `@zappyo/game-sdk` 123 tests (new: 7 for the Unity bridge, 3 README checks: every SDK
    call, every public C# call and every example folder appear in the guide); `@zappyo/test-fixtures` 32
    (new: each example build has its files and no inline script); worker pipeline integration test +4 (each
    example zip ends READY, Canvas detected as HTML5 and Phaser as PHASER, `LIFECYCLE` suggested only for
    the `-sdk` builds, the aspect ratio read); Playwright 10 passed on desktop and phone Chromium (each
    example reaches `playing`; the `-sdk` ones send `sdk_hello`, progress and `game_ready`, the plain ones
    no message; a Canvas round sends `game_over`, asks for the refused ad and plays again; no console
    error). Mutation check: 13 of 13 changes caught (removing `gameReady`, the progress call, the ad
    request or `autoFocus: false` from an example; not copying the SDK script; five bridge changes; two
    README changes).

### Website

- [x] **P2-FE-13 — Minimal game page** — Built (2026-12-06)
  - **Do:** Add the `games` service (get a game by slug with its playable data). Build
    `/games/{slug}` with only: breadcrumb, `PlayerFrame` with the player, a minimal action bar (icon, name,
    Restart, Fullscreen), title and short description. Draft, hidden or unknown slugs return 404. Load the
    player core on demand.
  - **Where:** `apps/web/app/(catalog)/games/[slug]/page.tsx`, `apps/web/features/player/`,
    `apps/web/features/game/`, `apps/web/services/games.service.ts`.
  - **Depends on:** P2-FE-10; backend public game resource; cache tag `game:{slug}`.
  - **Done when:** a game published from the admin panel can be opened and played on the public site.
  - **Tests:** component — the action bar buttons call the player. Playwright — see P2-FE-15; an
    unpublished slug returns 404; publishing then calling revalidation makes the page appear.
  - **Plan change (P2-FE-04):** the website's config is server-only, and the player runs in the browser.
    Pass `FrameHosting` from the server page as a prop: `gameDomain` and `gameDomainProtocol` from
    `getConfig()`, and `webOrigin` as `siteOrigin`.
  - **Plan change (P2-FE-06):** the public game resource must give every field of `PlayableGame`
    (`packages/game-adapters/src/types.ts`); map the API's names onto it in the `games` service. Since
    P2-FE-07 that includes the memory hint (`minMemoryMb`). Since P2-FE-08 it is a union on
    `integrationMethod`: an external game gives `externalUrl` and no build id or entry point. Since
    P2-FE-09 a hosted game also gives its `runtimeParameters` (an empty object when it has none).
  - **Plan change (P2-FE-10):** draw the player with `useGamePlayer` and `GamePlayerStage` inside
    `PlayerFrame`, and the action bar from the same object (`restart` with `canRestart`,
    `fullscreen.toggle` with `canFullscreen`). Give the player `key={game.gameKey}`. Log `onProblem` codes
    (no console in the browser: send them with the page's error reporting) and pass `onReportProblem` once
    the report dialog exists. The public resource also gives `aspectRatio`, `iconUrl` and `artworkUrl`.
    The unsupported screen's "links to other games" are the page's, around the player.
  - **Plan change (P2-BE-27):** the backend public game resource is `GET /v1/games/{slug}`
    (`PublicGameSchema`, [BE-0011](../../backend/decisions/BE-0011-minimal-public-game-resource-in-phase-2.md)):
    the page's texts and images and `play`, which with the title and images is a `PlayableGame`. Draft,
    hidden, disabled and unplayable games answer `404`. Nothing refreshes the website's copy until P3-BE-07,
    so cache it under `game:{slug}` with a short lifetime.
  - **Plan change (P2-FE-12):** `apps/web` has `@zappyo/game-adapters` as a development dependency only
    (for the player harness test); make it a dependency when the page imports it. The page's Playwright
    tests can follow `tests/player/sdk-examples.spec.ts`.
  - **Built (2026-12-06):**
    - The backend resource came first, as the new step P2-BE-27 (`GET /v1/games/{slug}`,
      [BE-0011](../../backend/decisions/BE-0011-minimal-public-game-resource-in-phase-2.md)).
    - `services/games.service.ts`: `getGame(slug)` gives `null` for a value that is not a slug (without
      asking the API) and for a `404`; other errors reach the error page. Cached under `game:{slug}` for 60
      seconds until P3-BE-07 sends refreshes.
    - `features/game`: `toPlayableGame` (the resource's `play` with the title and images).
      `features/player`: `PlayerFrame` (one `useGamePlayer` drives `GamePlayerStage` and the action bar),
      `PlayerActionBar` (icon, name, Restart only while playing, Fullscreen only when allowed, with its
      pressed state) and `LazyPlayerFrame` (`next/dynamic`, rendered on the server).
    - `app/(catalog)/games/[slug]/page.tsx`: breadcrumb (Home, the primary category as plain text until
      its page exists, the game), the player with `key={gameKey}`, the title as the only `h1` and the short
      description; `notFound()` for `null`; metadata title and description, `noindex, follow`.
    - [FE-0020](../decisions/FE-0020-minimal-game-page-cache-index-and-player-loading.md): the one-minute
      cache, no indexing, and the player as its own file. Measured: the page adds 1.9 KiB and the player
      file 11.8 KiB (gzipped) to what the home page loads, 13.7 KiB against the 40 kB budget.
    - `onProblem` is not sent anywhere: the website has no error reporting yet (decision 0011); the
      stage shows the error screen. `onReportProblem` waits for the report dialog (Phase 6).
      *Later (2026-12-16):* renamed `onReport`, called with the reason hint `NOT_LOADING` (P6-FE-08).
    - `@zappyo/game-adapters` is now a dependency of `apps/web`.
  - **Tests (built):**
    - Unit and component (11): `games.service.test.ts` (4: the server cache, `404` as `null`, no call for
      a value that is not a slug, other errors thrown), `playable-game.test.ts` (2), `player-action-bar.test.tsx`
      (5), `player-frame.test.tsx` (1: the bar calls the player's Restart and Fullscreen), `page.test.tsx`
      (2: metadata, `noindex` even where indexing is on, nothing for a missing game).
    - Playwright `tests/game-page.spec.ts` (3, on desktop and phone Chromium): unknown slug and a value that
      is not a slug answer `404`; a draft answers `404`, then published and refreshed it shows the
      breadcrumb, title, description, Play, a disabled Restart, its title and `noindex`, and no iframe; Play
      creates the frame at `http://{gameKey}.{GAME_DOMAIN}/{buildId}/index.html` (answered by the test with
      the Canvas SDK example), the game reaches its ready screen, Restart loads it again, no page error. The
      game is made with SQL (`tests/support/game-state.ts`) until the admin screens exist.
    - Mutation check: 13 hand-made changes (the slug check, `404` handling, the tag, the lifetime, Restart's
      disabled state, Fullscreen shown and its label, both action bar wires, the icon, `notFound()`, the
      page's `noindex`, the category in the breadcrumb); all 13 fail a test (the `noindex` one only after
      the page metadata test was added, since every test environment is `noindex` anyway).
    - Full website Playwright run on desktop and phone Chromium: 84 passed; the two phone gallery
      screenshots differ by 2% of pixels on this machine with or without this change (they pass in CI).

### Admin preview support

- [x] **P2-FE-14 — Preview mode for the admin panel** — Built (2026-12-06)
  - **Do:** Let the player accept a ready-made preview frame source issued by the backend (a short-lived
    URL on the preview host, with the token in its path) instead of building the public URL, and expose a debug event log. Export
    everything the admin panel needs from the package index.
  - **Where:** `packages/game-adapters/src/player/`, `packages/game-adapters/src/index.ts`.
  - **Depends on:** P2-FE-10; backend preview URL design.
  - **Done when:** the admin panel can render the same player for an unpublished build with no public URL
    logic of its own.
  - **Tests:** unit — a preview source must be on the game domain's preview host or it is refused; the
    expected message origin follows the preview host. Component — the debug log lists state changes and
    dropped messages.
  - **Plan change (P2-FE-04):** keep `buildSandbox` and `buildAllow` for the preview frame's attributes;
    only `src` comes from the backend. The admin panel's CSP `frame-src` is still `'none'`: the admin step
    that shows the preview adds the preview hosts on the preview route only (adminpanel/security.md).
  - **Plan change (P2-FE-05):** the debug log's dropped messages come from the host messenger's `onDrop`,
    with the reason code (`HostDropReason`). Its `gameOrigin` is the preview host's origin.
  - **Plan change (P2-FE-09):** the public URL carries the runtime parameters as its query string
    (`buildGameUrl`). Add them to the preview source the backend gives too, the same way, or a game that
    needs them behaves differently in the preview.
  - **Plan change (P2-FE-10):** the debug log can use `GamePlayer`'s `onEvent` (every event with its
    snapshot), `onMessage` and `onDrop`, which exist already. The preview source replaces the frame spec
    that `createPlayerController` builds once (`view.frameSpec`).
  - **Plan change (P2-FE-13):** the website's `PlayerFrame` (`apps/web/features/player/`) shows how one
    `useGamePlayer` drives both `GamePlayerStage` and an action bar. The admin panel builds its own frame the
    same way (its components may not import the website's), or uses `GamePlayer` with the debug log beside
    it.
  - **Built (2026-12-06):** ([FE-0021](../decisions/FE-0021-admin-preview-source-and-debug-log.md))
    - `frame/frame-builder.ts`: `buildPreviewUrl` accepts only this build's entry page on
      `preview-{gameKey}.{GAME_DOMAIN}` (same protocol and port), a token of URL-safe characters (16 to
      1024), the game's build id and encoded entry point, and no user name, query or fragment; else
      `invalid-preview-source`. It adds the runtime parameters. `buildPreviewFrameSpec` gives the same
      sandbox and `allow` list as public play. The parts shared with `buildGameUrl` (the domain, key and
      build id checks, the runtime parameters) are now small functions both use.
    - `previewSource` option of `createPlayerController`, `useGamePlayer` and `GamePlayer`; an external game
      with one is `not-hosted`. `attachFrame` takes the expected origin from the frame's own spec, so it is
      the preview host's.
    - `setPreviewSource` (called by the hook when the prop changes): at once while no game runs, else from
      the next frame; a refused address is a problem and removes the frame.
    - `player/player-debug-log.ts` (`usePlayerDebugLog`, the line wording, last 200 lines) and
      `player-debug-log-list.tsx` (`PlayerDebugLogList`), exported from the package index with the rest.
  - **Tests (built):**
    - `frame-builder.test.ts` (+22): the API's address as given; runtime parameters added; a nested encoded
      entry point on the local domain with its port; 17 refused addresses (the public host, another game,
      another site, a look-alike host, `http`, another port, a user name, no token, a short token, a token
      with other characters, another build, another entry point, a query, a fragment, a relative address, a
      `javascript:` address, not an address); domain, key and build id checks; the preview frame differs
      from public play only in `src`.
    - `player-controller.test.ts` (+7): the preview frame; messages from the public host dropped as
      `wrong-origin` and the preview host's accepted up to ready; a refused address and an external game are
      problems; a new address at once when idle and from Restart when playing; a refused new address
      removes the frame and is reported.
    - `game-player.test.tsx` (+1): through the hook, a new prop keeps the playing frame and Restart loads the
      new address.
    - `player-debug-log.test.tsx` (7): the preview with its log lists state changes, the dropped message
      and the game message with times; a refused address is logged; the limit and Clear; stable callbacks;
      every event's wording; payload cut; a dropped message's type.
    - Mutation check: 27 hand-made changes to the new code; all fail a test (the start-time one only after
      the log test's clock stopped starting at zero).
    - The website's player browser tests (`tests/game-page.spec.ts`, `tests/player/`), run again for the
      controller change: 16 passed on desktop and phone Chromium.

### Verification with real builds

- [x] **P2-FE-15 — Real-build verification**
  - **Do:** Write Playwright tests that play real builds served from the game domain in the local stack:
    the HTML5 Canvas fixture, the Phaser fixture, a real Unity WebGL build (compressed and uncompressed),
    an SDK fixture, a build that never becomes ready, and an authorised external URL. Record the result in
    the "engines verified" table in [../game-player.md](../game-player.md).
  - **Where:** `apps/web/tests/player/`, `tests/fixtures/`.
  - **Depends on:** P2-FE-13; backend upload and serving pipeline; owner-supplied Unity build and external
    URL.
  - **Done when:** each listed build reaches `playing` in the browser test, on desktop and phone projects.
  - **Tests:** Playwright — no iframe and no request to the game domain before Play; HTML5, Phaser and
    Unity reach `playing`; `.wasm` is served with the right content type and the build runs; the SDK
    fixture moves the progress bar and ends loading on `game_ready`; the never-ready build shows timeout
    and Retry works; desktop-only fixture on the phone project shows unsupported and no iframe; Fullscreen
    and exit work; the iframe has no forbidden sandbox token; a message posted from another origin changes
    nothing; the external game loads or shows the error state cleanly.
  - **Plan change (P2-FE-08):** the seeded trusted domains list is empty, so the website frames no external
    site. The external game test saves the external host's domain in the settings group `games` first,
    then waits for the website's list to refresh (up to five minutes; start the website for that test with
    a short period, or restart it) before it loads the game.
  - **Plan change (P2-FE-11):** the SDK fixture's build has `zappyo-sdk.js`, so its upload gets `LIFECYCLE`
    suggested; check that in the admin's runtime configuration, not only in the player.
  - **Plan change (P2-FE-12):** the HTML5 Canvas, Phaser and SDK fixtures are the `example-*.zip` builds
    (`example-canvas-sdk.zip` is the SDK fixture). `tests/player/sdk-examples.spec.ts` already plays them in
    the real controller; this step adds the upload, the processing, the game host and the real page. The
    Unity bridge (`examples/unity/`) is checked in the owner's Unity build here, and the result recorded in
    [../game-player.md](../game-player.md) section 14.
  - **Plan change (P2-FE-13):** `apps/web/tests/game-page.spec.ts` already opens the real page and plays the
    Canvas SDK example in it, and `apps/web/tests/support/game-state.ts` makes a published game with SQL.
    Here the game comes from a real upload, its processing and the game host instead of the SQL rows and the
    test's own `page.route` answers. Fullscreen on the real page is not tested yet.
  - **Plan change (order, 2026-12-06):** this step needs the whole system running together: the API, the
    worker (processing with ClamAV), the game-host proxy and the website. The admin end-to-end suite
    (admin plan P2-AD-24) builds that harness in `tests/e2e/` (the proxy container is already there, from
    scenario 5), and the backend's real-build step P2-BE-26 uses it too. So this step is built together with
    P2-AD-24, after the admin screens, and its tests may live in `tests/e2e/` instead of
    `apps/web/tests/player/`. Until then `apps/web/tests/player/sdk-examples.spec.ts` and
    `tests/game-page.spec.ts` cover the examples in the real player and on the real page.
  - **Plan change (built in parts, 2026-12-12):** the HTML5 Canvas, Phaser, SDK, never-ready and
    desktop-only builds need nothing from the owner, so they are built now, in `tests/e2e/real-builds/`
    (the e2e harness now starts the website too). The Unity builds and the external game wait for the
    owner's Unity WebGL build and an authorised external URL; the step is ticked only after them.
  - **Built (part 1, 2026-12-12):** `tests/e2e/real-builds/game-page.spec.ts` and
    `tests/e2e/fixtures/website.ts`. Each test uploads a real `example-*.zip` through the admin panel, lets
    the worker process it (ClamAV included), makes it live, publishes the game and refreshes the website's
    cache for it, then opens the real game page on the website (port 3102). The game host is the proxy
    container (`tests/e2e/fixtures/game-host.ts`); its `slowPaths` option holds answers for 400 ms so the
    progress bar can be seen moving, and `heldPaths` never answers, so a build never becomes ready.
    `playwright.config.ts` starts the website after the admin panel and gives the API `WEB_ORIGIN`.
  - **Tests (built, part 1; Desktop Chromium, Firefox and WebKit, Phone Chromium and WebKit):**
    - Canvas SDK example: no iframe and no request to the game host before Play; the progress bar shows a
      value between 0 and 100; the game reaches `ready` (`playing`); the iframe has the base sandbox tokens
      and none of the forbidden ones; Fullscreen and Exit fullscreen work.
    - Phaser SDK example and the Canvas example without the SDK reach `ready`.
    - Never ready (Canvas SDK with its assets held, loading time limit 5 s): a `game_ready` posted from the
      page's own origin changes nothing; the timeout message shows, Restart is disabled, and Retry loads
      `index.html` again and times out again.
    - Desktop-only (Canvas example, desktop only): the page says "Desktop only · keyboard required"; on a
      phone Play shows "This game does not run on this device." with no iframe and no request to the game
      host; on a desktop it plays.
    - The LIFECYCLE suggestion for an SDK build is checked in the admin's runtime configuration by
      scenario 13 (admin plan P2-AD-24).
    - The page is drawn on the server, and a press of Play before React has taken it over does nothing (seen
      on the phone WebKit project); `pressPlay` in `fixtures/website.ts` presses again until Play has gone.
  - **Fixed (found by these tests, 2026-12-12):** in WebKit the SDK's hello reaches the page a few
    milliseconds after the frame's `load`, so the hosted adapters showed an SDK game as playing before it
    was ready (the never-ready and progress checks failed in Desktop and Phone WebKit). After `load` the
    adapter now waits half a second for a late hello
    ([FE-0022](../decisions/FE-0022-wait-for-a-late-sdk-hello-after-load.md)); unit tests for a hello just
    after `load`, after the wait and a cancelled wait. Then 25 of 25 on the five projects, and 30 of 30 with
    each WebKit project three times. Checked against real faults, each in the browser where it shows:
    `allow-modals` added to the base sandbox (the sandbox check fails), the device check passing every
    device (the phone desktop-only check fails), the game's loading time limit ignored (the never-ready
    check fails) and the wait for a late hello removed (the never-ready check fails in Desktop WebKit):
    4 of 4.
  - **Built (part 2, the external game, 2026-12-14):** scenario 15 (admin plan P2-AD-24 part C) loads a
    real MarketJS game on the game page, in CI only ([decision 0022](../../decisions/0022-third-party-game-test-runs-only-in-ci.md)).
    For it the website reads the trusted external domains every `WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS`
    (`apps/web/lib/config.ts`: optional, 1 to 3600, 300 by default); `proxy.ts` now makes its trusted
    domains source on the first request, so the setting is read at run time. The end-to-end website sets it
    to 1. Tests: `lib/config.test.ts` (the default, a set value, and 0, 1.5 and a word refused). The game
    page's result is recorded in P2-AD-24 part C.
  - **Result (part 2, CI, 2026-12-14):** in all five browser projects the game's own page loads in our
    frame (its address, its title "Cool Pong" and its canvas), through the trusted-domain CSP. The game's
    own script then leaves its canvas unsized inside a frame on our test site (two CI runs), while on its own
    page it sizes it; that is the game site's choice, so the test checks the loaded page, and
    [../game-player.md](../game-player.md) section 14 records the external iframe as "Loads", not as played.
  - **Built (part 3, open-source engine samples, 2026-12-14):** the owner approved open-source samples for
    the engines without an owner build ([decision 0023](../../decisions/0023-open-source-engine-samples-as-test-builds.md)).
    `tests/e2e/real-builds/game-page.spec.ts` publishes and plays the Three.js and PlayCanvas samples (they
    draw more than 30 frames in the sandboxed frame) and the official Godot "Pong" demo exported by the
    Godot editor (the engine prints its version, its loading screen goes and its canvas shows).
    `tests/e2e/real-builds/engine-samples-preview.spec.ts` previews all three in the admin panel. A browser
    without WebGL gets the player's "Your browser does not support WebGL." and no frame; the tests check
    that and are then skipped, so they never report a game they did not play.
  - **Tests (part 3):** 24 passed and 6 skipped across the five projects in the development sandbox: its
    headless Desktop Firefox has no WebGL, so the six Firefox tests checked the WebGL message and skipped.
    CI (2026-12-14, commit 5bd7c28): the same, 24 passed and 6 skipped; GitHub's headless Firefox has no
    WebGL either. Construct has no open-source export (its runtime is Scirra's), so it still waits for the
    owner, with Unity WebGL.
  - **Built, part 4 — Unity WebGL with Brotli files (2026-12-15, at the owner's request):** a test in
    `tests/e2e/real-builds/game-page.spec.ts` uploads the open-source Unity sample (decision 0023, amended: a
    Unity 6 WebGL 2 build of `UnityWebGL-LoadingTest`, MIT, Brotli, no decompression fallback), publishes it
    and plays it on the game page: the sample's page marks its loading screen `finished` once
    `createUnityInstance` has started, its canvas shows, its three Brotli files came from the game host with
    `200` and `Content-Encoding: br`, and the loader printed none of its warnings about WebAssembly streaming
    or still-compressed data. `engine-samples-preview.spec.ts` previews it in the admin panel to the same
    `finished` mark. A browser without WebGL 2 gets the player's "Your browser does not support WebGL 2."
    (`playWebGlGame` now takes the WebGL level a game needs). One fix in the harness: a browser never decodes
    an answer handed to it with `route.fulfill`, so Unity first stopped with "Unable to parse …
    framework.js.br"; `fixtures/game-host.ts` now decodes a `br` or `gzip` answer before handing it over and
    keeps every header, as a real connection would (a real connection from the browser to the test proxy
    was tried first: Chromium's Local Network Access check blocks it, because the handed page counts as
    public). Still open here: Unity's Gzip, uncompressed and decompression-fallback builds and the Unity
    bridge (`packages/game-sdk/examples/unity/`), which needs a build made with it; all wait for the owner.
  - **Tests (part 4):** in the sandbox the Unity tests pass in Desktop Chromium and WebKit and Phone Chromium
    and WebKit; headless Desktop Firefox has no WebGL, so there the website test checks the "WebGL 2"
    message and is skipped, and the preview test is skipped. All of `tests/e2e/real-builds/` on the five
    projects: 57 passed and 8 skipped (Firefox's WebGL tests). The whole Desktop Chromium suite passes with
    the decoding helper (one run of the Three.js sample test failed once under load and passed 3 of 3 on
    its own). Checked against a real fault: handing the Brotli files over undecoded made Unity stop and the
    test fail.
    CI (CI run 49459434323, commit cf021d3, 2026-12-15): the same, the Unity tests passed on the four projects with WebGL and were skipped in
    Firefox.
  - **Built, part 5 — re-packed Gzip and uncompressed Unity (2026-12-15, at the owner's request):** the
    Unity tests in `game-page.spec.ts` and `engine-samples-preview.spec.ts` run once per mode (Brotli, Gzip,
    uncompressed; the last two re-packed from the sample, decision 0023). Each plays until Unity has
    started, its framework, data and WebAssembly files come from the game host with `200` and the right
    `Content-Encoding` (`br`, `gzip` or none), and the loader prints no warning about streaming compilation
    or compressed data. The decompression-fallback mode and the Unity bridge still wait for the owner.
  - **Tests (part 5):** the six Unity tests pass in Desktop Chromium and WebKit and Phone Chromium and
    WebKit and are skipped in Firefox (no WebGL); all of `tests/e2e/real-builds/` on the five projects: 73
    passed and 12 skipped. Checked against a real fault: with the
    game-host helper no longer decoding gzip (the browser then gets the compressed bytes, as with a missing
    `Content-Encoding`), the Gzip game-page test fails: Unity never starts.
  - **Built, part 6 — Unity from upload to published through the panel (2026-12-15):** for the phase's exit
    criterion, `publishRealBuild` in `tests/e2e/fixtures/website.ts` takes `publishWith: 'panel'`: after the
    build is processed and made live it uploads an image, fills every publish requirement (after
    processing, so the worker's Unity settings are kept) and presses Publish on the Publication tab, where
    the default still publishes straight in PostgreSQL. The Unity Brotli game-page test uses it, so one
    test takes a real Unity build from upload to published and playing.
  - **Tests (part 6):** the Unity Brotli test passes on Desktop Chromium and WebKit and Phone Chromium and
    WebKit and is skipped in Firefox (no WebGL); the Gzip and uncompressed tests still pass on both
    Chromium projects. CI (CI run 49490592686, commit 6db8063, 2026-12-15): passed.
  - **Done (2026-12-19):** the owner chose to launch with the tested open-source samples; Construct and
    Unity's decompression fallback stay "not verified" and the owner sends builds later if needed
    ([decision 0038](../../decisions/0038-owner-launch-answers.md) point 14). Every listed build reaches
    `playing` on the desktop and phone projects: HTML5 Canvas, Phaser, the SDK fixture, Unity WebGL
    compressed (an open-source Unity 6 build with Brotli files, and Gzip re-packed from it) and uncompressed
    (re-packed), with the never-ready and desktop-only checks, and the external game's page loads in our
    frame (scenario 15). Headless Firefox has no WebGL, so there the WebGL tests check the player's message
    and are skipped. Not verified, and recorded so in [../game-player.md](../game-player.md) section 14:
    Construct, the Unity decompression fallback, and the Unity bridge (`packages/game-sdk/examples/unity/`),
    which needs a Unity build made with it; each waits for a build the owner may send later (P8-FE-06).
  - **Tests (passed, 2026-12-19):** CI run 50470290464 (commit 2d75caa, 2026-12-19), all 12 jobs green: in
    "Browser tests (scenarios, all browsers)" all of `tests/e2e/real-builds/` passed on the five projects,
    88 passed and 12 skipped (the WebGL tests in headless Firefox), and scenario 15 passed on all five;
    "Browser tests (website, Chromium)" passed the website's own player and game-page tests.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Message schemas, state machine, checks, frame builder, host messaging, registry, each adapter, the SDK | Vitest |
| Component | `GamePlayer` states, iframe lifecycle, action bar | Vitest + Testing Library |
| End-to-end | Real HTML5, Phaser and Unity builds; SDK progress; timeout; unsupported; fullscreen; sandbox; message origin; 404 for unpublished | Playwright |
| Manual checks | Play each fixture on one real phone and one real desktop browser; try the Unity build on a mid-range phone | — |

## Definition of done

- [x] All steps ticked. (2026-12-19, P2-FE-15 last.)
- [x] All tests listed above pass in CI. (CI run 50470290464, commit 2d75caa, 2026-12-19: the unit and
  component tests in "Format, lint, type-check, unit tests, build", the end-to-end tests in the website and
  scenarios browser jobs. The manual checks on a real phone and desktop are not done: checks on real devices
  wait until after launch, [decision 0038](../../decisions/0038-owner-launch-answers.md) point 15.)
- [x] Lint and type-check pass. (The same CI run.)
- [x] The "engines verified" table lists only engines whose real build ran in P2-FE-15. (2026-12-19:
  Construct and Unity's decompression fallback are "Not verified (no build)" in
  [../game-player.md](../game-player.md) section 14.)
- [x] kyp docs updated (see below). (Checked in P2-PL-07: part 1 on 2026-12-14, the closing status lines on
  2026-12-19.)

## Docs to update when this plan is finished

- [../game-player.md](../game-player.md) — final interface, message list, an "engines verified" table.
- [../security.md](../security.md) — final sandbox and `allow` lists.
- [../folder-structure.md](../folder-structure.md) — the two packages as built.
- [../routing-and-rendering.md](../routing-and-rendering.md) — the game page row.
- [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| — | Nothing. Until 2026-12-19, P2-FE-15 waited for a Unity WebGL build with the decompression fallback, one made with our Unity bridge, and a Construct build; the owner chose to launch with the open-source samples ([decision 0038](../../decisions/0038-owner-launch-answers.md) point 14), so those stay not verified. Construct uses the hosted HTML5 adapter but is not called verified until a real build is tested. | — |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | P2-FE-04 also adds the game domain to the CSP `frame-src`, which P1-FE-10 left at `'none'`. |
| 2026-12-05 | Recorded the owner's answers of 2026-12-05: embedding permission is confirmed for all external sites, so the external part of P2-FE-15 is no longer blocked. |
| 2026-12-05 | Reviewed against Phase 1 as built (P1-PL-11). Paths fit the code. Screenshot baselines are the ones Playwright's own Chromium draws in CI ([../testing.md](../testing.md)); `Permissions-Policy` no longer names `browsing-topics`, and features a game iframe may be granted must stay out of it. The P2-PL-01 review still runs at phase start. |
| 2026-12-06 | Reviewed at phase start (P2-PL-01). P2-FE-04 builds the game URL from `GAME_DOMAIN_PROTOCOL` and `GAME_DOMAIN` (locally `http://{gameKey}.games.localhost:8080`), not a fixed `https://`. The preview source from the API carries its token in the path (P2-BE-19). The Phaser and HTML5 Canvas examples of P2-FE-12 are the real builds for those engines. |
| 2026-12-06 | Note added to P2-FE-11 by P2-BE-17: suggest SDK capabilities in the build job's `CONFIGURE` stage once the SDK script's name is fixed. |
| 2026-12-06 | Note added to P2-FE-11 by P2-BE-19: games may load scripts only from their own origin, so the SDK ships inside the build or its host is added to `script-src`. |
| 2026-12-06 | P2-FE-01 built: `@zappyo/game-sdk` with the version 1 message schemas, `parseMessage`, `createMessage` and the capability map, on `zod/mini` (FE-0015). Notes added to P2-FE-05 (the host keeps origin, source, session value, capability and rate limit), P2-FE-06 (test that the two capability lists match) and P2-FE-11 (use the shared functions; measure the script with `zod/mini` inside). |
| 2026-12-06 | P2-FE-01: `@zappyo/game-sdk` now compiles with the `DOM` library; its first CI build failed without it. getting-started.md says to run `pnpm build` after adding a package or changing a `tsconfig`. |
| 2026-12-06 | P2-FE-02 built: `@zappyo/game-adapters` with the player state machine. Notes added to P2-FE-03 (narrow the reason code) and P2-FE-10 (how to run the machine, the iframe exists while loading, no-adapter and page-hidden cases). |
| 2026-12-06 | P2-FE-03 built: the pre-load checks and `detectEnvironment`. Offline is an `unsupported` reason, not an `error` (game-player.md section 7 changed to match the state diagram). `game-adapters` imports types from `validation`. Notes added to P2-FE-06 (the arrow exists), P2-FE-07 (the shared checks cover WebGL 2 and WebAssembly) and P2-FE-10 (how to run the checks; the offline screen). |
| 2026-12-06 | P2-FE-04 built: the frame builder; the game key rule and the permission features moved to `validation`; the website reads `GAME_DOMAIN` and frames only game hosts. Notes added to P2-FE-08 (same sandbox; add external hosts to `frame-src`), P2-FE-10 (create the iframe from `buildFrameSpec`), P2-FE-13 (pass the hosting values as a prop) and P2-FE-14 (same attributes; the admin CSP). |
| 2026-12-06 | P2-FE-05 built: the host messenger (the eight checks, plus duplicate and too many open requests), the handshake, request answers, refusals for a missing capability and the rate limits. The capability-list test of P2-FE-06 is done here. Notes added to P2-FE-06 (one messenger per frame load), P2-FE-10 (lifetime, visibility pause, answering requests), P2-FE-11 (a time limit on every request) and P2-FE-14 (the debug log reads `onDrop`). |
| 2026-12-06 | P2-FE-06 built: the adapter types, the engine-to-adapter data map, the registry and the hosted HTML5 adapter (ready on `game_ready` when the SDK said hello before `load`, otherwise on `load`). Notes added to P2-FE-07, P2-FE-08 and P2-FE-09 (register before the hosted adapter; the fields to add to `PlayableGame`), P2-FE-10 (how the player uses an adapter) and P2-FE-13 (the public resource gives `PlayableGame`). |
| 2026-12-06 | P2-FE-07 built: the Unity WebGL adapter, registered before the hosted HTML5 adapter. The adapter interface gained `warnings` (reason codes that never stop the game); Unity warns on a phone from a 100 MB memory hint, which `PlayableGame` now carries. Notes added to P2-FE-08 and P2-FE-09 (give the adapter a `warnings` function), P2-FE-10 (show warnings on the idle screen) and P2-FE-13 (the memory hint in the public resource). |
| 2026-12-06 | P2-FE-08 built: the external iframe adapter, `PlayableGame` as a union of hosted and external games, and the external frame builder (same sandbox and `allow` list). The website's `frame-src` now allows the trusted external domains, read from `GET /v1/settings` every five minutes ([FE-0016](../decisions/FE-0016-external-frame-hosts-from-public-settings.md)). Notes added to P2-FE-09 (a custom game is hosted), P2-FE-10 (the union and the new error codes), P2-FE-13 (the public resource is the union) and P2-FE-15 (save a trusted domain before the external game test); a note for P2-AD-14 in the admin plan. |
| 2026-12-06 | P2-FE-09 built: the custom adapter, asked first. The runtime parameters are in `HostedPlayableGame` and go into the entry URL's query string for every hosted game, since every game has a runtime configuration. Notes added to P2-FE-13 (the public resource gives the runtime parameters) and P2-FE-14 (add them to the preview source). |
| 2026-12-06 | P2-FE-10 built: the GamePlayer core as a controller without React, the `useGamePlayer` hook, the stage and fullscreen ([FE-0017](../decisions/FE-0017-player-controller-hook-and-stage.md)). A hidden page pauses the game; open requests are refused with the messenger's new `refuseOpenRequests()`; `PlayableGame` gained the aspect ratio and images. Notes added to P2-FE-13 (how the page uses the hook; the key; the new fields) and P2-FE-14 (the debug callbacks; the frame spec); a note for P7-FE-03 (sending a running session when the tab closes). |
| 2026-12-06 | P2-FE-11 built: `createGameSdk` (handshake, no-op mode, requests with time limits, host events) and the one-file script `zappyo-sdk.js`, bundled with esbuild and shipped inside each game build ([FE-0018](../decisions/FE-0018-sdk-script-ships-inside-each-build.md)); size limit 12 KiB gzipped (10,807 bytes measured). `fatalError` added to the public API. The worker suggests `LIFECYCLE` for builds that load the SDK. Notes added to P2-FE-12 (copy the script; `window.ZappyoGameSDK`) and P2-FE-15 (check the suggestion). |
| 2026-12-06 | P2-FE-12 built: the Star Catcher examples (Canvas and Phaser 4, each with and without the SDK), the Unity WebGL bridge, the developer guide `packages/game-sdk/README.md`, the `example-*.zip` fixtures and a browser test that plays each example in the real player controller ([FE-0019](../decisions/FE-0019-example-games-and-their-browser-check.md)). Phaser 4.2.1 added as a development dependency of `packages/game-sdk`. Notes added to P2-FE-13 (`apps/web` dependency; the test pattern) and P2-FE-15 (the fixtures; checking the Unity bridge). |
| 2026-12-06 | P2-FE-13 built: the minimal game page `/games/{slug}` with the player (`PlayerFrame`, `PlayerActionBar`, loaded as its own file), `getGame` cached for a minute under `game:{slug}`, `noindex` until Phase 3 ([FE-0020](../decisions/FE-0020-minimal-game-page-cache-index-and-player-loading.md)). Its public resource came first as backend step P2-BE-27. Notes added to P2-FE-14 and P2-FE-15. |
| 2026-12-06 | P2-FE-14 built: the player takes the API's preview address (`previewSource`), checked against the build's preview host, token, build and entry point, with the sandbox of public play; a refreshed address is used from the next frame; the debug log (`usePlayerDebugLog`, `PlayerDebugLogList`) ([FE-0021](../decisions/FE-0021-admin-preview-source-and-debug-log.md)). Note added to the admin plan's P2-AD-19. |
| 2026-12-06 | P2-FE-15 is built together with the admin end-to-end suite (P2-AD-24), which starts the worker, the game-host proxy and the website; the frontend steps before it are done. |
| 2026-12-12 | P2-FE-15 part 1 built in `tests/e2e/real-builds/`: the Canvas, Phaser, SDK, never-ready and desktop-only builds are uploaded, processed, published and played on the real game page in all five browser projects; HTML5 Canvas and Phaser are now verified in [../game-player.md](../game-player.md) section 14. The tests found that WebKit delivers the SDK's hello just after the frame's `load`: the hosted adapters now wait half a second for it ([FE-0022](../decisions/FE-0022-wait-for-a-late-sdk-hello-after-load.md)). The Unity builds and the external game still wait for the owner; the step stays open. |
| 2026-12-14 | P2-FE-15 part 2: the external game is played by scenario 15 in CI (decision 0022). New optional setting `WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS` for how often the website reads the trusted external domains; the end-to-end website uses 1 second. The "Testing summary" heading, lost in an earlier edit, is back. |
| 2026-12-14 | P2-FE-15: the external game's CI result (its page loads in our frame; its own script does not start there, the game site's choice, so section 14 says "Loads"). Part 3: the open-source Three.js, PlayCanvas and Godot samples are previewed and played (decision 0023); a browser without WebGL gets the player's message and the test is skipped. |
| 2026-12-14 | P2-FE-15: CI result recorded for parts 2 and 3 (scenario 15 passes in all five projects; the samples in the four with WebGL). |
| 2026-12-14 | Blocked items: Godot, PlayCanvas and Three.js are verified (part 3); only Construct and the Unity part wait. |
| 2026-12-14 | P2-PL-07 review, frontend part: game-player.md, security.md, folder-structure.md, routing-and-rendering.md and the README match the player, the SDK and the game page as built. Status `Blocked`: P2-FE-15 waits for the Unity WebGL and Construct builds. |
| 2026-12-15 | P2-FE-15 part 4: the open-source Unity 6 Brotli sample (decision 0023, amended) is previewed and played on the game page until Unity has started, with its Brotli files served `Content-Encoding: br`; the game-host helper decodes encoded answers as a browser would; `playWebGlGame` takes the WebGL level. game-player.md section 14 and testing.md flow 5 updated. Unity's other modes and the bridge still wait. |
| 2026-12-15 | P2-FE-15 part 4 passed in CI (CI run 49459434323, commit cf021d3, 2026-12-15): the Unity tests on Desktop Chromium and WebKit and Phone Chromium and WebKit, skipped in Firefox; the scenarios job 182 passed, 8 skipped. |
| 2026-12-15 | P2-FE-15 part 5: the Unity preview and game-page tests run for Brotli and the re-packed Gzip and uncompressed variants; game-player.md section 14 updated. Status and blocked items name only the Unity decompression fallback, the bridge and Construct. |
| 2026-12-15 | P2-FE-15 part 6: the Unity Brotli game-page test publishes with the panel's Publish button, so a real Unity build goes from upload to published and playing in one test (the phase's exit criterion). |
| 2026-12-19 | P2-FE-15 ticked after the owner's answer ([decision 0038](../../decisions/0038-owner-launch-answers.md) point 14: launch with the tested open-source samples). Evidence: CI run 50470290464 (commit 2d75caa), all 12 jobs green, `tests/e2e/real-builds/` 88 passed and 12 skipped (Firefox, no WebGL). Construct, Unity's decompression fallback and the Unity bridge are recorded as not verified; real-device checks wait until after launch (point 15). Definition of done checked; blocked items cleared; status `Done`, with those exceptions. |
