/**
 * The proxy reads the hosts it adds to the Content Security Policy (ad providers, the consent tool, Google Analytics, trusted
 * game sites) from the API's public settings at most once per `WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS`: one
 * second in these tests (playwright.config.ts). The policy is enforced (P8-FE-07), so a test that turns a
 * provider on must wait until the policy names it, or the browser blocks its script.
 */
import { expect, type APIRequestContext } from '@playwright/test';
import { adCspSources, CONSENT_TOOL_CSP_SOURCES, PROVIDER_CSP_SOURCES } from '@zappyo/ad-providers';
import { dataOf, PublicSettingsSchema } from '@zappyo/validation';

import {
  GOOGLE_ANALYTICS_CSP_SOURCES,
  googleAnalyticsCspSources,
} from '../../lib/google-analytics-csp';

/** Every script host the settings can add to the policy. */
const SETTINGS_SCRIPT_HOSTS = [
  ...new Set([
    ...Object.values(PROVIDER_CSP_SOURCES).flatMap((sources) => sources.scriptSources),
    ...Object.values(CONSENT_TOOL_CSP_SOURCES).flatMap((sources) => sources.scriptSources),
    ...GOOGLE_ANALYTICS_CSP_SOURCES.scriptSources,
  ]),
];

/** The settings' script hosts that the policy of the homepage names now. */
async function settingsHostsInPolicy(request: APIRequestContext): Promise<string[]> {
  const policy = (await request.get('/')).headers()['content-security-policy'] ?? '';
  const scriptSources =
    policy
      .split(';')
      .map((directive) => directive.trim().split(/\s+/u))
      .find(([name]) => name === 'script-src') ?? [];
  return SETTINGS_SCRIPT_HOSTS.filter((host) => scriptSources.includes(host));
}

/** Waits until the policy names exactly the script hosts the public settings call for. */
export async function waitForPolicyToFollowSettings(request: APIRequestContext): Promise<void> {
  const response = await request.get('/api/v1/settings');
  const settings = dataOf(PublicSettingsSchema).parse(await response.json()).data;
  const wanted = new Set([
    ...adCspSources(settings.adSources).scriptSources,
    ...(googleAnalyticsCspSources(settings.googleAnalyticsMeasurementId)?.scriptSources ?? []),
  ]);
  const expected = SETTINGS_SCRIPT_HOSTS.filter((host) => wanted.has(host));
  await expect.poll(() => settingsHostsInPolicy(request)).toEqual(expected);
}
