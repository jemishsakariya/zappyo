import { describe, expect, it } from 'vitest';

import {
  GOOGLE_ANALYTICS_CSP_SOURCES,
  googleAnalyticsCspSources,
  googleAnalyticsIdOf,
} from './google-analytics-csp';
import { buildContentSecurityPolicy } from './security-headers';

const BASE = {
  nonce: 'abc',
  development: false,
  imageSources: [],
  frameSources: [],
  reportOnly: true,
  servedOverHttps: true,
};

describe('Google Analytics in the policy (P7-FE-06)', () => {
  it('names no Google host without a measurement id, or with one that is not real', () => {
    expect(googleAnalyticsCspSources(null)).toBeNull();
    expect(googleAnalyticsCspSources('')).toBeNull();
    expect(googleAnalyticsCspSources("G-ABC'; script-src *")).toBeNull();
    expect(googleAnalyticsCspSources('UA-12345-1')).toBeNull();
    const policy = buildContentSecurityPolicy({ ...BASE, analyticsSources: null });
    expect(policy).not.toMatch(/google/);
  });

  it('adds the script, image and connection hosts once an id is set, and never a frame', () => {
    expect(googleAnalyticsCspSources('G-AB12CD34EF')).toBe(GOOGLE_ANALYTICS_CSP_SOURCES);
    const policy = buildContentSecurityPolicy({
      ...BASE,
      analyticsSources: googleAnalyticsCspSources('G-AB12CD34EF'),
    });
    expect(policy).toContain("script-src 'self' 'nonce-abc' https://*.googletagmanager.com;");
    expect(policy).toMatch(/img-src [^;]*https:\/\/\*\.google-analytics\.com/);
    expect(policy).toMatch(
      /connect-src 'self' https:\/\/\*\.google-analytics\.com https:\/\/\*\.analytics\.google\.com https:\/\/\*\.googletagmanager\.com;/,
    );
    expect(policy).toContain("frame-src 'none'");
  });

  it('accepts only an id exactly as the settings store it', () => {
    expect(googleAnalyticsIdOf('G-AB12CD34EF')).toBe('G-AB12CD34EF');
    expect(googleAnalyticsIdOf(' g-ab12cd34ef ')).toBeNull();
    expect(googleAnalyticsIdOf(null)).toBeNull();
  });
});
