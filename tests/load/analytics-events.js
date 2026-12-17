/**
 * Visitors' browsers sending analytics batches (P8-BE-08, P8-PL-10): `POST /v1/analytics/events` with one to
 * five events, each request from one of 50,000 visitor addresses and a new tab, so the per-address and
 * per-tab limits (120 a minute) see many visitors, as in production. The API must believe
 * `X-Forwarded-For` from the load generator: start it with `API_TRUSTED_PROXIES=127.0.0.1` locally.
 *
 *   k6 run -e API_URL=http://localhost:4610 -e RATE=100 -e DURATION=1m analytics-events.js
 *
 * Every answer must be `202`. The events land in the API's Redis buffer; run the worker to store them.
 */
import { check } from 'k6';
import http from 'k6/http';

import { readCatalogue } from './lib/catalogue.js';
import {
  apiUrl,
  BROWSER_USER_AGENT,
  constantRate,
  pick,
  randomId,
  setting,
  visitorAddress,
} from './lib/settings.js';

export const options = {
  scenarios: { batches: constantRate(50, '1m', 'sendBatch') },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<100'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  return readCatalogue(1);
}

function gameEvents(gameId, occurredAt) {
  const loadMs = 500 + Math.floor(Math.random() * 4_000);
  return [
    {
      name: 'page_view',
      occurredAt,
      properties: { path: '/game/a-game', pageType: 'GAME', referrerHost: null, gameId },
    },
    { name: 'game_player_load', occurredAt, properties: { gameId } },
    { name: 'game_play_click', occurredAt, properties: { gameId } },
    {
      name: 'game_load_success',
      occurredAt,
      properties: { gameId, buildId: null, loadMs, signal: 'FRAME_LOAD' },
    },
    {
      name: 'game_session_end',
      occurredAt,
      properties: { gameId, durationSeconds: Math.floor(Math.random() * 900) },
    },
  ];
}

export function sendBatch(catalogue) {
  const occurredAt = new Date().toISOString();
  const events = gameEvents(pick(catalogue.gameIds), occurredAt).slice(
    0,
    1 + Math.floor(Math.random() * 5),
  );
  const visitor = Math.floor(Math.random() * 50_000);
  const response = http.post(
    `${apiUrl()}/v1/analytics/events`,
    JSON.stringify({ tabId: randomId(22), events }),
    {
      headers: {
        'content-type': 'application/json',
        origin: setting('WEB_ORIGIN', 'http://localhost:3000'),
        'user-agent': BROWSER_USER_AGENT,
        'x-forwarded-for': visitorAddress(visitor),
      },
      tags: { name: 'analytics-events' },
    },
  );
  check(response, { 'status is 202': (answer) => answer.status === 202 });
}
