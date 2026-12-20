/**
 * The owner's launch target (P8-PL-10, decision 0038), all at once on one API:
 *
 * - `visits`: 50,000 visits a day. At the busiest hour (PEAK_FACTOR times the day's average) with
 *   PAGES_PER_VISIT pages each, that is ceil(50,000 × 3 × 3 / 86,400) = 6 page renders a second.
 * - `players`: 500 players active at the same time. Each one opens a game (the page render, the proxy's
 *   origin check for the game's first file, an analytics batch), plays for 30 to 90 seconds, and starts
 *   again: about 8 of each a second.
 * - `burst`: 1,000 connections at the same time, each sending page reads one after another with no pause,
 *   for BURST_DURATION, starting after the steady load has run for a minute.
 *
 *   k6 run -e API_URL=http://127.0.0.1:4610 -e WEBSITE_SECRET=… -e INTERNAL_SECRET=… launch-target.js
 *
 * SCALE (default 1) multiplies the three sizes, for a short check of the script on a small machine, e.g.
 * `-e SCALE=0.05`. The pass rules are the thresholds below; results go to kyp/backend/performance.md
 * section 6. The API must believe `X-Forwarded-For` from the load generator (`API_TRUSTED_PROXIES`).
 */
import { sleep } from 'k6';

import { sendBatch } from './analytics-events.js';
import { readCatalogue } from './lib/catalogue.js';
import { setting } from './lib/settings.js';
import { checkOrigin } from './origin-check.js';
import { renderPage } from './public-reads.js';

const SECONDS_A_DAY = 86_400;

const scale = Number(setting('SCALE', '1'));
const visitsPerDay = Number(setting('VISITS_PER_DAY', '50000'));
const pagesPerVisit = Number(setting('PAGES_PER_VISIT', '3'));
const peakFactor = Number(setting('PEAK_FACTOR', '3'));
const players = Math.max(1, Math.round(Number(setting('PLAYERS', '500')) * scale));
const burstConnections = Math.max(1, Math.round(Number(setting('BURST', '1000')) * scale));
const pageRate = Math.max(
  1,
  Math.ceil(((visitsPerDay * pagesPerVisit * peakFactor) / SECONDS_A_DAY) * scale),
);
const duration = setting('DURATION', '5m');

export const options = {
  scenarios: {
    visits: {
      executor: 'constant-arrival-rate',
      exec: 'visit',
      rate: pageRate,
      timeUnit: '1s',
      duration,
      preAllocatedVUs: Math.max(10, pageRate * 2),
      maxVUs: Math.max(50, pageRate * 8),
    },
    players: {
      executor: 'constant-vus',
      exec: 'play',
      vus: players,
      duration,
    },
    burst: {
      executor: 'constant-vus',
      exec: 'visit',
      vus: burstConnections,
      duration: setting('BURST_DURATION', '1m'),
      startTime: '1m',
      tags: { phase: 'burst' },
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    // The steady load keeps the page targets of public-reads.js; the burst may be slower but must answer.
    'http_req_duration{scenario:visits}': ['p(95)<300'],
    'http_req_duration{scenario:players}': ['p(95)<300'],
    'http_req_duration{scenario:burst}': ['p(95)<2000'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  return readCatalogue(5);
}

/** One page render by the website's server. */
export function visit(catalogue) {
  renderPage(catalogue);
}

/** One active player: opens a game, plays for a while. */
export function play(catalogue) {
  renderPage(catalogue);
  if (catalogue.builds.length > 0) {
    checkOrigin(catalogue);
  }
  sendBatch(catalogue);
  sleep(30 + Math.random() * 60);
}
