/**
 * The trusted external domains (kyp/backend/game-pipeline.md section 12) as CSP `frame-src` sources, so
 * the website can frame external games and nothing else from outside the game domain
 * (kyp/frontend/security.md section 3).
 *
 * `proxy.ts` runs for every page, so it never calls the API on its own: it reads the list through a cache
 * that asks the API's public settings (`fetchTrustedDomains`) at most once per `maxAgeMs`. Kept free of
 * server-only imports, like `security-headers.ts`.
 */
import { TrustedDomainSchema } from '@zappyo/validation';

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

export interface TrustedDomainsSource {
  /** The list, from the cache while it is fresh; one request at a time asks the API. */
  readonly current: () => Promise<readonly string[]>;
}

export interface TrustedDomainsSourceOptions {
  readonly load: () => Promise<readonly string[]>;
  readonly maxAgeMs?: number;
  readonly now?: () => number;
}

/**
 * Caches the list for `maxAgeMs`. When the API cannot be read, the last list is kept (an empty one at
 * first) until the next try, so a down API slows one page per period, not every page.
 */
export function createTrustedDomainsSource(
  options: TrustedDomainsSourceOptions,
): TrustedDomainsSource {
  const maxAgeMs = options.maxAgeMs ?? TRUSTED_DOMAINS_MAX_AGE_MS;
  const now = options.now ?? (() => Date.now());
  let cached: { domains: readonly string[]; readAt: number } | undefined;
  let pending: Promise<readonly string[]> | undefined;

  async function refresh(): Promise<readonly string[]> {
    let domains = cached?.domains ?? [];
    try {
      domains = await options.load();
    } catch {
      // Keep the last list. The browser reports a blocked external frame as a CSP violation.
    }
    cached = { domains, readAt: now() };
    pending = undefined;
    return domains;
  }

  return {
    current: () => {
      if (cached !== undefined && now() - cached.readAt < maxAgeMs) {
        return Promise.resolve(cached.domains);
      }
      pending ??= refresh();
      return pending;
    },
  };
}
