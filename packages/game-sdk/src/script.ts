/**
 * The entry of the one-file SDK script, `zappyo-sdk.js` (kyp/frontend/game-player.md section 9). A game
 * copies the file into its build and loads it with `<script src="zappyo-sdk.js"></script>`; the script
 * puts one SDK on `window.ZappyoGameSDK`. `scripts/build-sdk-script.mjs` bundles it with esbuild.
 */
import { createGameSdk, type GameSdk } from './sdk.js';

declare global {
  interface Window {
    ZappyoGameSDK?: GameSdk;
  }
}

// Loading the script twice keeps the first SDK, so its handshake is not started again.
window.ZappyoGameSDK ??= createGameSdk();
