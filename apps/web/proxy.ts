/**
 * Runs before every page render: creates the request's CSP nonce and sends the Content Security Policy.
 * Next.js reads the policy from the request headers and puts the nonce on its own scripts; the root layout
 * reads `x-nonce` for ours (kyp/frontend/security.md section 3). The headers that never change are set in
 * `next.config.ts`. While maintenance mode is on, it answers visitor pages with the maintenance page
 * instead (kyp/frontend/routing-and-rendering.md section 8). The game page of a game with cross-origin
 * isolation on gets the isolation headers, and no other page does (FE-0035).
 */
import { type NextRequest, NextResponse } from 'next/server';

import { adCspSources } from '@zappyo/ad-providers';
import { ingestOriginOf } from '@zappyo/monitoring';

import { getConfig } from '@/lib/config';
import {
  createGameIsolationSource,
  gamePageSlugOf,
  ISOLATED_PAGE_HEADERS,
  PAGE_ISOLATION_HEADER,
  PAGE_ISOLATION_ON,
  type GameIsolationSource,
} from '@/lib/cross-origin-isolation';
import { googleAnalyticsCspSources } from '@/lib/google-analytics-csp';
import {
  createCspSettingsSource,
  externalFrameSources,
  type CspSettingsSource,
} from '@/lib/external-frame-sources';
import {
  createMaintenanceSource,
  maintenanceAnswer,
  staysOpenDuringMaintenance,
  type MaintenanceState,
} from '@/lib/maintenance';
import { formCspSources } from '@/lib/page-csp-sources';
import {
  buildContentSecurityPolicy,
  CONTENT_SECURITY_POLICY_HEADER,
  CONTENT_SECURITY_POLICY_REPORT_ONLY,
  createNonce,
  cspReportEndpointOf,
  NONCE_HEADER,
  REPORTING_ENDPOINTS_HEADER,
  reportingEndpointsHeaderOf,
} from '@/lib/security-headers';
import type { SettingsSource } from '@/lib/settings-source';
import { fetchGameIsolation } from '@/services/game-isolation.service';
import { fetchMaintenance } from '@/services/maintenance.service';
import { fetchCspSettings } from '@/services/trusted-domains.service';

/**
 * The trusted external domains and the ad sources, cached for the whole process (one read of the API per
 * period). Made on the first request, so the configuration is read at run time, not while the app is built.
 */
let cspSettings: CspSettingsSource | undefined;

function cspSettingsSource(): CspSettingsSource {
  cspSettings ??= createCspSettingsSource({
    load: () => fetchCspSettings(getConfig().apiInternalUrl),
    maxAgeMs: getConfig().trustedDomainsMaxAgeMs,
  });
  return cspSettings;
}

/** The maintenance switch, cached for the whole process for at most 30 seconds (decision 0025 point 5). */
let maintenance: SettingsSource<MaintenanceState> | undefined;

function maintenanceSource(): SettingsSource<MaintenanceState> {
  maintenance ??= createMaintenanceSource({
    load: () => fetchMaintenance(getConfig().apiInternalUrl),
  });
  return maintenance;
}

/** Each game's isolation switch, cached for the whole process for at most 30 seconds (FE-0035). */
let gameIsolation: GameIsolationSource | undefined;

function gameIsolationSource(): GameIsolationSource {
  gameIsolation ??= createGameIsolationSource({
    load: (slug) => fetchGameIsolation(getConfig().apiInternalUrl, slug),
  });
  return gameIsolation;
}

/** Whether this page is the game page of an isolated game. Only game pages ask. */
function isIsolatedGamePage(pathname: string): Promise<boolean> {
  const slug = gamePageSlugOf(pathname);
  return slug === null ? Promise.resolve(false) : gameIsolationSource().isIsolated(slug);
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const webConfig = getConfig();
  const nonce = createNonce();
  const [{ trustedDomains, adSources, googleAnalyticsMeasurementId }, maintenanceState, isolated] =
    await Promise.all([
      cspSettingsSource().current(),
      maintenanceSource().current(),
      isIsolatedGamePage(request.nextUrl.pathname),
    ]);
  const externalSources = externalFrameSources(trustedDomains);
  const reportEndpoint = cspReportEndpointOf(webConfig.webOrigin);
  const ingestOrigin =
    webConfig.monitoring.dsn === null ? null : ingestOriginOf(webConfig.monitoring.dsn);
  const policy = buildContentSecurityPolicy({
    nonce,
    development: webConfig.environment === 'development',
    imageSources: [webConfig.mediaOrigin],
    // Game frames only: their own hosts under the game domain (kyp/frontend/game-player.md section 1) and
    // the trusted external sites (section 4, external-iframe).
    frameSources: [webConfig.gameFrameSource, ...externalSources],
    // The hosts of the ad providers and consent tool the admins switched on, and no other (P5-FE-13).
    adSources: adCspSources(adSources),
    // Google Analytics' hosts, only while an admin has set a measurement id (P7-FE-06).
    analyticsSources: googleAnalyticsCspSources(googleAnalyticsMeasurementId),
    // The bot-check widget and the upload host, on every page: a link keeps the first page's policy (FE-0034).
    pageSources: formCspSources({ storageUploadOrigin: webConfig.storageUploadOrigin }),
    // The error tracker, only while a DSN is set (FE-0032).
    monitoringSources: ingestOrigin === null ? [] : [ingestOrigin],
    // Violations are reported to our own API (P8-FE-07).
    reportEndpoint,
    reportOnly: CONTENT_SECURITY_POLICY_REPORT_ONLY,
    servedOverHttps: webConfig.webOrigin.startsWith('https://'),
  });
  const reportingEndpoints = reportingEndpointsHeaderOf(reportEndpoint);

  if (maintenanceState.isEnabled && !staysOpenDuringMaintenance(request.nextUrl.pathname)) {
    const answer = maintenanceAnswer(maintenanceState, nonce);
    return new NextResponse(answer.body, {
      status: answer.status,
      headers: {
        ...answer.headers,
        [CONTENT_SECURITY_POLICY_HEADER]: policy,
        [REPORTING_ENDPOINTS_HEADER]: reportingEndpoints,
      },
    });
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(NONCE_HEADER, nonce);
  requestHeaders.set(CONTENT_SECURITY_POLICY_HEADER, policy);
  // Only the proxy says a page is isolated: a value the browser sent is dropped.
  requestHeaders.delete(PAGE_ISOLATION_HEADER);
  if (isolated) {
    requestHeaders.set(PAGE_ISOLATION_HEADER, PAGE_ISOLATION_ON);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(CONTENT_SECURITY_POLICY_HEADER, policy);
  response.headers.set(REPORTING_ENDPOINTS_HEADER, reportingEndpoints);
  if (isolated) {
    for (const [name, value] of Object.entries(ISOLATED_PAGE_HEADERS)) {
      response.headers.set(name, value);
    }
  }
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not the API, built files, images or the favicon.
      source: '/((?!api/|_next/static|_next/image|favicon.ico).*)',
      // Link prefetches reuse the policy of the page that made them.
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
