/**
 * The parts of the API's public settings the Content Security Policy is built from
 * (kyp/frontend/security.md section 3): the trusted external domains (kyp/backend/game-pipeline.md
 * section 12) as `frame-src` sources, so the website can frame external games and nothing else from outside
 * the game domain, and the enabled ad providers and consent tool (`adSources`, P5-FE-13), whose hosts come
 * from `adCspSources` in `@zappyo/ad-providers`.
 *
 * `proxy.ts` runs for every page, so it never calls the API on its own: it reads them through a cache
 * (`settings-source.ts`) that asks the API's public settings (`fetchCspSettings`) at most once per
 * `maxAgeMs`. Kept free of server-only imports, like `security-headers.ts`.
 */
import { TrustedDomainSchema, type PublicSettings } from '@zappyo/validation';

import { createSettingsSource, type SettingsSource } from './settings-source';

/**
 * How long the proxy uses the list before asking again, by default: the API's own cache time for public
 * settings. `WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS` changes it.
 */
export const TRUSTED_DOMAINS_MAX_AGE_MS = 5 * 60_000;

/**
 * `https://{domain}` and `https://*.{domain}` for each trusted domain, as the API's check allows the
 * domain and its subdomains. A value that is not a plain domain is left out: it goes into a header.
 */
export function externalFrameSources(domains: readonly string[]): string[] {
  return domains
    .filter((domain) => TrustedDomainSchema.safeParse(domain).data === domain)
    .flatMap((domain) => [`https://${domain}`, `https://*.${domain}`]);
}

/** What the policy reads from the public settings. */
export type CspSettings = {
  readonly trustedDomains: readonly string[];
  readonly adSources: PublicSettings['adSources'];
  /** Google Analytics' measurement id (P7-FE-06): its hosts are allowed only while one is set. */
  readonly googleAnalyticsMeasurementId: string | null;
};

/** Before the API has answered: no external site, no ad provider host and no Google Analytics. */
export const NO_CSP_SETTINGS: CspSettings = {
  trustedDomains: [],
  adSources: { providers: [], consentTool: 'NONE' },
  googleAnalyticsMeasurementId: null,
};

/** The policy's settings, from memory while they are fresh. */
export type CspSettingsSource = SettingsSource<CspSettings>;

export interface CspSettingsSourceOptions {
  readonly load: () => Promise<CspSettings>;
  readonly maxAgeMs?: number;
  readonly now?: () => number;
}

/**
 * Caches the settings for `maxAgeMs` (`createSettingsSource`). While the API has never answered, they are
 * empty: no external site is framed and no ad provider host is allowed, and the browser reports either as
 * a CSP violation.
 */
export function createCspSettingsSource(options: CspSettingsSourceOptions): CspSettingsSource {
  return createSettingsSource<CspSettings>({
    load: options.load,
    maxAgeMs: options.maxAgeMs ?? TRUSTED_DOMAINS_MAX_AGE_MS,
    initial: NO_CSP_SETTINGS,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
}
