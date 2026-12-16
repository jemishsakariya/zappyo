/**
 * Maintenance mode on the website (kyp/frontend/routing-and-rendering.md section 8, decision 0025 point 5).
 * While the setting is on, `proxy.ts` answers every visitor page with the maintenance page before anything
 * reads the API: `503`, `Retry-After` and `Cache-Control: no-store`. The switch is read from the API's
 * public settings at most every 30 seconds, so turning it on or off reaches the site within that. Kept free
 * of server-only imports, like `security-headers.ts`.
 */
import { MAINTENANCE_LOGO_PATH, maintenancePageHtml } from './maintenance-page';
import { createSettingsSource, type SettingsSource } from './settings-source';

/** How long the proxy trusts the switch it read last (decision 0025 point 5: at most 30 seconds). */
export const MAINTENANCE_MAX_AGE_MS = 30_000;

/** What the proxy needs to know, from `GET /v1/settings`. */
export interface MaintenanceState {
  readonly isEnabled: boolean;
  readonly message: string;
  readonly retryAfterSeconds: number;
  /** The site name, for the page's title and the logo's text alternative. */
  readonly siteName: string;
}

/**
 * Until the API has answered once, the site is open: failing to read the switch must not close the site,
 * as the API's own check does (`settings.maintenance-mode.ts`).
 */
export const MAINTENANCE_UNKNOWN: MaintenanceState = {
  isEnabled: false,
  message: '',
  retryAfterSeconds: 0,
  siteName: '',
};

export function createMaintenanceSource(options: {
  readonly load: () => Promise<MaintenanceState>;
  readonly now?: () => number;
}): SettingsSource<MaintenanceState> {
  return createSettingsSource({
    load: options.load,
    maxAgeMs: MAINTENANCE_MAX_AGE_MS,
    initial: MAINTENANCE_UNKNOWN,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
}

/**
 * The paths that keep working while maintenance is on: `/internal/*` (the health check the proxy and
 * Docker ask, and the API's cache refresh) and the logo the maintenance page shows.
 */
export function staysOpenDuringMaintenance(pathname: string): boolean {
  return (
    pathname === '/internal' ||
    pathname.startsWith('/internal/') ||
    pathname === MAINTENANCE_LOGO_PATH
  );
}

/** The answer to a visitor page while maintenance is on. */
export interface MaintenanceAnswer {
  readonly status: 503;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export function maintenanceAnswer(state: MaintenanceState, nonce: string): MaintenanceAnswer {
  return {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'retry-after': String(state.retryAfterSeconds),
      // Never kept by a browser, the CDN or the reverse proxy: the site must come back the moment it is on.
      'cache-control': 'no-store',
    },
    body: maintenancePageHtml({ siteName: state.siteName, message: state.message, nonce }),
  };
}
