/**
 * The trusted external domains (kyp/backend/game-pipeline.md section 12) as CSP `frame-src` sources, so
 * the website can frame external games and nothing else from outside the game domain
 * (kyp/frontend/security.md section 3).
 *
 * `proxy.ts` runs for every page, so it never calls the API on its own: it reads the list through a cache
 * (`settings-source.ts`) that asks the API's public settings (`fetchTrustedDomains`) at most once per
 * `maxAgeMs`. Kept free of server-only imports, like `security-headers.ts`.
 */
import { TrustedDomainSchema } from '@zappyo/validation';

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

/** The trusted domains, from memory while they are fresh. */
export type TrustedDomainsSource = SettingsSource<readonly string[]>;

export interface TrustedDomainsSourceOptions {
  readonly load: () => Promise<readonly string[]>;
  readonly maxAgeMs?: number;
  readonly now?: () => number;
}

/**
 * Caches the list for `maxAgeMs` (`createSettingsSource`). While the API has never answered, the list is
 * empty: no external site is framed, and the browser reports a blocked external frame as a CSP violation.
 */
export function createTrustedDomainsSource(
  options: TrustedDomainsSourceOptions,
): TrustedDomainsSource {
  return createSettingsSource<readonly string[]>({
    load: options.load,
    maxAgeMs: options.maxAgeMs ?? TRUSTED_DOMAINS_MAX_AGE_MS,
    initial: [],
    ...(options.now === undefined ? {} : { now: options.now }),
  });
}
