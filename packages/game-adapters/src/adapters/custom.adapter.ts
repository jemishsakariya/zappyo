/**
 * Games with the custom integration method or the custom game type (Method D;
 * kyp/frontend/game-player.md section 4). They are uploaded builds whose admin set advanced options on the
 * Game configuration tab: a custom entry point, runtime parameters, extra sandbox tokens and browser
 * features.
 *
 * Every hosted game honours those options, because the frame builder reads them for all of them: the
 * entry point and the runtime parameters build the URL (each name and value encoded), and only the
 * sandbox tokens and features on the fixed allowlists reach the frame (`buildSandbox`, `buildAllow`), so
 * no configuration can add a forbidden token. This adapter loads a custom game the same way and is asked
 * first, so a custom game never falls to a general adapter.
 */
import { runChecks } from '../checks/checks.js';
import type { GameAdapter } from '../types.js';
import { adapterNameFor } from './adapter-names.js';
import { attachFrame, buildHostedFrame } from './hosted-html5.adapter.js';

export const customAdapter: GameAdapter = {
  name: 'custom',
  canHandle: (game) => adapterNameFor(game) === 'custom',
  checkSupport: (game, environment) => runChecks(game, environment),
  warnings: () => [],
  buildFrame: buildHostedFrame,
  attach: attachFrame,
};
