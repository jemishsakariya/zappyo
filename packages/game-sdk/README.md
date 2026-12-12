# Zappyo Game SDK

The Zappyo Game SDK is a small, optional script for games played on Zappyo. With it, a game can:

- show its real loading progress in the player, and tell the player when it is ready;
- report rounds starting and ending, so the player knows the natural breaks;
- ask for an ad at a natural break, and for a rewarded ad;
- save and load a little progress for the player;
- pause and mute when the player asks it to (around an ad, or when the tab is hidden).

A game without the SDK plays too: the player shows it once its page has loaded. Every call is safe when the
game runs outside Zappyo (on your own computer, or on another site): the SDK then does nothing, and every
answer is the polite "no".

How it works inside the platform: [kyp/frontend/game-player.md](../../kyp/frontend/game-player.md)
sections 9 and 10.

## Quick start

1. **Copy `zappyo-sdk.js` into your game build**, next to your `index.html`. Build it from this package
   with `pnpm --filter @zappyo/game-sdk build`; it is `dist/zappyo-sdk.js` (about 11 KB gzipped). Keep the
   file name: Zappyo looks for it when your build is uploaded and suggests the basic SDK feature.
2. **Load it before your game's own script**, from the build itself (a game can only load scripts from
   its own address):

   ```html
   <script src="zappyo-sdk.js"></script>
   <script src="game.js"></script>
   ```

3. **Call it from your game.** `window.ZappyoGameSDK` is the SDK:

   ```js
   const sdk = window.ZappyoGameSDK;

   // Start this at once, before your page has finished loading. If the player hears nothing from the
   // SDK by half a second after the page's load event, it treats the game as one without the SDK.
   const features = await sdk.initialize();

   sdk.loadingProgress(40); // 0 to 100, as your game loads
   sdk.loadingProgress(100);
   sdk.gameReady(); // loading is over; the player shows the game

   sdk.gameStarted(); // a round starts
   sdk.gameOver(score); // a round ends: a natural break
   ```

Games that bundle their own code can use the package instead of the script: `createGameSdk()` from
`@zappyo/game-sdk` makes the same object. (The package lives in this repository; it is not published to the
npm registry yet.)

## Every call

| Call                       | What it does                                                                                                                                                                                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `initialize()`             | Says hello to the player. Resolves with the features this game may use, for example `['LIFECYCLE', 'PROGRESS']`. Outside Zappyo, or when no player answers within 3 seconds, it resolves with `[]` and the SDK does nothing from then on. Calling it again gives the same answer. Calls made before `initialize()` are ignored. |
| `loadingProgress(percent)` | Loading progress, 0 to 100, for the player's progress bar. Values outside are clamped.                                                                                                                                                                                                                                          |
| `gameReady()`              | Loading is over and the game can be shown. Call it once.                                                                                                                                                                                                                                                                        |
| `gameStarted()`            | A round or level started.                                                                                                                                                                                                                                                                                                       |
| `gamePaused()`             | The player paused the game with your game's own control.                                                                                                                                                                                                                                                                        |
| `gameResumed()`            | The player resumed it.                                                                                                                                                                                                                                                                                                          |
| `gameOver(score)`          | A round ended: a natural break. The score is optional.                                                                                                                                                                                                                                                                          |
| `fatalError(message)`      | The game cannot go on. The player shows its error screen. The text is only logged.                                                                                                                                                                                                                                              |
| `requestAd(adType)`        | Asks for an ad at a natural break: `'interstitial'`, or `'rewarded'` for a reward. **It always resolves**, with `{ status, rewarded }`: `status` is `'shown'`, `'skipped'` or `'unavailable'`; give the reward only when `rewarded` is `true`. Continue the game when it resolves.                                              |
| `saveProgress(data)`       | Saves a small JSON value (at most 16 KB as JSON) for this player and game. Resolves `true` when saved, `false` when not. Rejects (a `RangeError`) a value that is not JSON or is too large.                                                                                                                                     |
| `loadProgress()`           | Resolves with the saved value, or `null`.                                                                                                                                                                                                                                                                                       |
| `on(event, listener)`      | Listens to the player: `'pause'` and `'resume'` (with `{ reason }`: `'ad'`, `'visibility'` or `'user'`) and `'mute'` (with `{ muted }`). Returns a function that stops listening. Pause your game loop and sound on `pause`, and go on at `resume`.                                                                             |

## Features

An admin switches features on for each game. A call for a feature the game does not have is answered at
once, without asking the player: `requestAd` with `unavailable`, `saveProgress` with `false`,
`loadProgress` with `null`.

| Feature            | Unlocks                                                                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LIFECYCLE`        | Your ready, start and end events are counted in Zappyo's statistics. Switched on by itself when the first build of a game includes `zappyo-sdk.js`; an admin can change it. |
| `ADS_INTERSTITIAL` | `requestAd('interstitial')`                                                                                                                                                 |
| `ADS_REWARDED`     | `requestAd('rewarded')`                                                                                                                                                     |
| `PROGRESS`         | `saveProgress` and `loadProgress`                                                                                                                                           |

Answers that never come count as "no": an ad after 2 minutes, saving and loading after 10 seconds.

## The examples

Each example is a small real game, **Star Catcher**: catch falling stars with a basket (mouse, finger or
arrow keys; P pauses). Every example comes with and without the SDK, so you can see exactly what the SDK
adds: the calls are marked `SDK:` in the code.

| Folder                                             | Engine                                                       |
| -------------------------------------------------- | ------------------------------------------------------------ |
| [`examples/canvas-sdk`](./examples/canvas-sdk)     | HTML5 Canvas in plain JavaScript, with the SDK               |
| [`examples/canvas-plain`](./examples/canvas-plain) | The same, without the SDK                                    |
| [`examples/phaser-sdk`](./examples/phaser-sdk)     | Phaser 4, with the SDK                                       |
| [`examples/phaser-plain`](./examples/phaser-plain) | The same, without the SDK                                    |
| [`examples/unity`](./examples/unity)               | The Unity WebGL bridge: `ZappyoSdk.jslib` and `ZappyoSdk.cs` |

`pnpm --filter @zappyo/game-sdk build` writes each example as a complete build to `dist/examples/<name>/`,
with `zappyo-sdk.js` and Phaser (`lib/phaser.min.js`) copied in. Zip a folder's contents and upload it, or
open it with any static file server.

### Plain JavaScript and HTML5 Canvas

Add the two script tags above. Call `initialize()` first, report progress while you load your assets, and
call `gameReady()` when the first screen is drawn. See `examples/canvas-sdk/game.js`.

### Phaser

Load Phaser and `zappyo-sdk.js` from the build, then your game. Call `initialize()` before you create the
`Phaser.Game`, report the loader's progress, and call `gameReady()` at the end of the first scene's
`create()`:

```js
this.load.on('progress', (share) => sdk.loadingProgress(share * 100));
```

Set `autoFocus: false` in the game config: a game frame may not take the focus by itself, and the
player's first click gives it. See `examples/phaser-sdk/game.js`.

### Unity WebGL

1. Put `examples/unity/ZappyoSdk.jslib` in `Assets/Plugins/WebGL/` and `examples/unity/ZappyoSdk.cs`
   anywhere under `Assets/`.
2. Add the `ZappyoSdk` component to one game object in your first scene. Its name is used to send the
   answers back, so do not rename it while the game runs.
3. In your WebGL template (`Assets/WebGLTemplates/<yours>/index.html`), copy `zappyo-sdk.js` into the
   template folder, load it before the Unity loader, start the handshake at once, and pass Unity's own
   loading progress to the player:

   ```html
   <script src="zappyo-sdk.js"></script>
   <script>
     window.ZappyoGameSDK.initialize();
   </script>
   <!-- … the template's loader script … -->
   <script>
     createUnityInstance(canvas, config, (progress) => {
       window.ZappyoGameSDK.loadingProgress(progress * 100);
     });
   </script>
   ```

4. From C#, call `ZappyoSdk.Instance.GameReady()` once your first scene is ready. The other calls are
   the ones in the table above: `LoadingProgress(percent)`, `GameStarted()`, `GamePaused()`,
   `GameResumed()`, `GameOver(score)` (the score may be left out), `FatalError(message)`,
   `RequestAd("rewarded", (status, rewarded) => …)`, `SaveProgress(json, ok => …)` and
   `LoadProgress(json => …)` (`null` when nothing is saved). `ZappyoSdk.Instance.Features` and the
   `Initialized` event give the features. Listen to `Paused`, `Resumed` and `MuteChanged` to stop the game
   loop and the sound.

In the Unity Editor every call does nothing and answers like outside Zappyo. The bridge is tested against
a stand-in for the Unity runtime (`src/unity-bridge.test.ts`); it has not yet run in a real Unity build.

### A game on your own site (external iframe)

Zappyo can show a game from your own website in its player, if an admin has added your domain to its
trusted list. Your page must allow being framed by Zappyo: no `X-Frame-Options: DENY` or `SAMEORIGIN`, and a
`Content-Security-Policy: frame-ancestors` that includes `https://zappyo.games`.

Without the SDK, the player shows your page once it has loaded. With it, add `zappyo-sdk.js` to your page
like any other script, and call the SDK as above: it talks only to the Zappyo page that frames yours. Your
page runs in a sandbox without pop-ups or top-level navigation, and without camera, microphone or
location unless an admin allows them.

## Rules for a game build

- Load every file with a relative path from the build (`assets/star.svg`, not `/assets/star.svg` or
  another host): each game is served from its own address, and only network hosts an admin allows can be
  reached.
- Do not open pop-ups or change the top page: the frame's sandbox blocks them.
- Upload the build as a ZIP of its folder, with `index.html` at the top or in one folder.
