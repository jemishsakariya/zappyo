import { describe, expect, it } from 'vitest';

import { BOT_CHECK_ORIGIN, formCspSources } from './page-csp-sources';
import { buildContentSecurityPolicy } from './security-headers';

const UPLOAD_ORIGIN = 'https://upload.zappyo.games';

/** The policy with the form sources, as a map from directive name to its sources. */
function policyWithFormSources(): Map<string, string[]> {
  const policy = buildContentSecurityPolicy({
    nonce: 'abc123==',
    development: false,
    imageSources: ['https://media.zappyo.games'],
    frameSources: ['https://*.play.zappyo.games'],
    pageSources: formCspSources({ storageUploadOrigin: UPLOAD_ORIGIN }),
    reportOnly: false,
    servedOverHttps: true,
  });
  return new Map(
    policy.split('; ').map((directive) => {
      const [name = '', ...sources] = directive.split(' ');
      return [name, sources];
    }),
  );
}

describe('formCspSources', () => {
  it('gives the widget its script and frame, and the uploads their storage origin', () => {
    expect(formCspSources({ storageUploadOrigin: UPLOAD_ORIGIN })).toEqual({
      scriptSources: [BOT_CHECK_ORIGIN],
      frameSources: [BOT_CHECK_ORIGIN],
      connectSources: [UPLOAD_ORIGIN],
    });
  });

  it('adds exactly those sources to the policy, after our own (P8-FE-07: on every page)', () => {
    const policy = policyWithFormSources();
    expect(policy.get('script-src')).toEqual(["'self'", "'nonce-abc123=='", BOT_CHECK_ORIGIN]);
    expect(policy.get('frame-src')).toEqual(['https://*.play.zappyo.games', BOT_CHECK_ORIGIN]);
    expect(policy.get('connect-src')).toEqual(["'self'", UPLOAD_ORIGIN]);
  });
});
