/**
 * Settings every load script shares (P8-BE-08, P8-PL-10, kyp/backend/performance.md section 6). Values come
 * from k6's `-e NAME=value` options, never from a file, so no secret is written into the repository.
 *
 * - `API_URL`: the API to load, e.g. `http://localhost:4610` (required).
 * - `WEB_ORIGIN`: the website's origin, sent as `Origin` by the visitors' browsers (default
 *   `http://localhost:3000`).
 * - `WEBSITE_SECRET`: `API_WEBSITE_SECRET`, for the website server's reads (BE-0025).
 * - `INTERNAL_SECRET`: `API_INTERNAL_SECRET`, for the proxy's game-origin check.
 * - `ADMIN_SESSION_TOKEN`: printed by `pnpm db:seed:large -- --admin-session`.
 * - `ADMIN_COOKIE`: the admin cookie's name (default `zappyo_admin`; `__Host-zappyo_admin` on https).
 * - `RATE`, `DURATION`: the arrival rate (requests a second) and how long to hold it, per script.
 */

/** Reads a `-e` option, or stops the run when a required one is missing. */
export function setting(name, fallback) {
  const value = __ENV[name];
  if (value !== undefined && value !== '') {
    return value;
  }
  if (fallback === undefined) {
    throw new Error(`Set ${name} with -e ${name}=…`);
  }
  return fallback;
}

export function apiUrl() {
  return setting('API_URL').replace(/\/$/, '');
}

/** A desktop browser's user agent: the analytics rules drop requests without a plausible one. */
export const BROWSER_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

/** The headers of the website server's own reads, which are not rate-limited per address. */
export function websiteServerHeaders() {
  return { 'x-website-secret': setting('WEBSITE_SECRET'), 'user-agent': 'zappyo-web' };
}

/**
 * A visitor's address from the documentation ranges' neighbour 10.0.0.0/8, one per virtual visitor, so the
 * per-address limits see many visitors. The API believes it only from a trusted proxy
 * (`API_TRUSTED_PROXIES`), which is how it reaches the API in production too.
 */
export function visitorAddress(visitor) {
  return `10.${(visitor >> 16) & 255}.${(visitor >> 8) & 255}.${visitor & 255}`;
}

const ID_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** A random id of `length` URL-safe characters, as the website's tab id. */
export function randomId(length) {
  let id = '';
  for (let index = 0; index < length; index += 1) {
    id += ID_CHARACTERS[Math.floor(Math.random() * ID_CHARACTERS.length)];
  }
  return id;
}

export function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/** The arrival-rate scenario every script uses: `RATE` requests a second for `DURATION`. */
export function constantRate(defaultRate, defaultDuration, exec) {
  const rate = Number(setting('RATE', String(defaultRate)));
  return {
    executor: 'constant-arrival-rate',
    exec,
    rate,
    timeUnit: '1s',
    duration: setting('DURATION', defaultDuration),
    preAllocatedVUs: Math.max(10, rate),
    maxVUs: Math.max(50, rate * 4),
  };
}
