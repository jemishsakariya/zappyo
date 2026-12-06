/**
 * Games on a trusted external site (Method C; kyp/frontend/game-player.md section 4). The frame gets the
 * game's own `https` URL and exactly the sandbox and `allow` list of a hosted game; messages are expected
 * from the URL's origin (`attachFrame` reads it from the frame's `src`).
 *
 * The API checked the domain and the site's embedding rules when the URL was saved, and checks them again
 * every day. A site that later refuses to be framed cannot be detected from our page (the frame is on
 * another origin, and browsers fire `load` on a blocked frame too): without the SDK the player shows
 * whatever the browser draws, and the daily check hides the game. A frame that never loads ends in the
 * timeout state.
 */
import { runChecks } from '../checks/checks.js';
import { buildExternalFrameSpec, FrameBuildError } from '../frame/frame-builder.js';
import type { GameAdapter } from '../types.js';
import { adapterNameFor } from './adapter-names.js';
import { attachFrame } from './hosted-html5.adapter.js';

export const externalIframeAdapter: GameAdapter = {
  name: 'external-iframe',
  canHandle: (game) => adapterNameFor(game) === 'external-iframe',
  checkSupport: (game, environment) => runChecks(game, environment),
  warnings: () => [],
  buildFrame: (game, hosting) => {
    // An uploaded build marked with the external engine: the registry's data and the game disagree.
    if (game.integrationMethod !== 'EXTERNAL_URL') {
      throw new FrameBuildError('not-external', 'This game has no external address.');
    }
    return buildExternalFrameSpec(game, hosting);
  },
  attach: attachFrame,
};
