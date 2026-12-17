/**
 * The admin panel's hot reads (P8-BE-08): the game table (orders, a search, a status filter), the
 * dashboard, and the analytics reports for a month and for a year, as one signed-in admin. The session
 * comes from `pnpm db:seed:large -- --admin-session`; `global-admin` allows 600 requests a minute per
 * session, so keep `RATE` at 8 or less.
 *
 *   k6 run -e API_URL=http://localhost:4610 -e ADMIN_SESSION_TOKEN=… -e RATE=5 -e DURATION=1m admin.js
 */
import { check } from 'k6';
import http from 'k6/http';

import { apiUrl, constantRate, pick, setting } from './lib/settings.js';

export const options = {
  scenarios: { admin: constantRate(4, '1m', 'readAdmin') },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{kind:table}': ['p(95)<500'],
    'http_req_duration{kind:dashboard}': ['p(95)<1000'],
    'http_req_duration{kind:report}': ['p(95)<2000'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const DAY_MS = 24 * 60 * 60 * 1_000;

function day(daysAgo) {
  return new Date(Date.now() - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

const READS = [
  ['table', '/v1/admin/games?page=1&pageSize=25'],
  ['table', '/v1/admin/games?page=1&pageSize=25&sort=-playsCount'],
  ['table', '/v1/admin/games?page=4&pageSize=25&status=PUBLISHED'],
  ['table', '/v1/admin/games?page=1&pageSize=25&q=dragon'],
  ['dashboard', '/v1/admin/dashboard'],
  ['report', () => `/v1/admin/analytics/overview?from=${day(30)}&to=${day(1)}`],
  ['report', () => `/v1/admin/analytics/games?from=${day(30)}&to=${day(1)}&page=1&pageSize=25`],
  ['report', () => `/v1/admin/analytics/overview?from=${day(365)}&to=${day(1)}`],
];

export function readAdmin() {
  const [kind, path] = pick(READS);
  const url = `${apiUrl()}${typeof path === 'function' ? path() : path}`;
  const response = http.get(url, {
    headers: {
      cookie: `${setting('ADMIN_COOKIE', 'zappyo_admin')}=${setting('ADMIN_SESSION_TOKEN')}`,
    },
    tags: { kind, name: kind },
  });
  check(response, { 'status is 200': (answer) => answer.status === 200 });
}
