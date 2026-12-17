/**
 * The proxy's game-origin check (P8-BE-08): `GET /internal/game-origin-check`, asked before the proxy
 * serves a game file, for the most popular uploaded games' active builds. The API caches each game's
 * answer for 5 seconds, so this measures mostly the cached path, as the game domain sees it.
 *
 *   k6 run -e API_URL=http://localhost:4610 -e INTERNAL_SECRET=… -e GAME_HOST=games.localhost \
 *     -e RATE=200 -e DURATION=1m origin-check.js
 *
 * `GAME_HOST` is `GAME_DOMAIN` without its port. Every answer must be `204`.
 */
import { check } from 'k6';
import http from 'k6/http';

import { readCatalogue } from './lib/catalogue.js';
import { apiUrl, constantRate, pick, setting } from './lib/settings.js';

export const options = {
  scenarios: { checks: constantRate(100, '1m', 'checkOrigin') },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<50'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

/** The files a game page asks for first. */
const GAME_FILES = ['index.html', 'game.js', 'assets/sprites.png', 'audio/music.ogg'];

export function setup() {
  const catalogue = readCatalogue(2);
  if (catalogue.builds.length === 0) {
    throw new Error('No uploaded game among the most popular: nothing to check.');
  }
  return catalogue;
}

export function checkOrigin(catalogue) {
  const build = pick(catalogue.builds);
  const response = http.get(`${apiUrl()}/internal/game-origin-check`, {
    headers: {
      'x-internal-secret': setting('INTERNAL_SECRET'),
      'x-zappyo-host': `${build.gameKey}.${setting('GAME_HOST', 'games.localhost')}`,
      'x-zappyo-game-key': build.gameKey,
      'x-zappyo-build-id': build.buildId,
      'x-zappyo-file-path': pick(GAME_FILES),
    },
    tags: { name: 'game-origin-check' },
  });
  check(response, { 'status is 204': (answer) => answer.status === 204 });
}
