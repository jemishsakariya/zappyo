import { describe, expect, it } from 'vitest';

import { queuePrefixOf, stableJobId } from './job-spec.js';

describe('stableJobId', () => {
  it('joins the parts with dots and never contains a colon', () => {
    expect(stableJobId('process-build', '0190f0f0')).toBe('process-build.0190f0f0');
    expect(stableJobId('send-email', 'submission-approved:42')).toBe(
      'send-email.submission-approved.42',
    );
  });
});

describe('queuePrefixOf', () => {
  it('puts BullMQ keys next to the other Redis keys of the environment', () => {
    expect(queuePrefixOf('production')).toBe('zappyo:prod:bull');
    expect(queuePrefixOf('test', 'tabc')).toBe('zappyo:test:tabc:bull');
  });
});
