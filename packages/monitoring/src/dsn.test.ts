import { describe, expect, it } from 'vitest';

import { ingestOriginOf, isSentryDsn } from './dsn.js';

describe('isSentryDsn', () => {
  it.each([
    'https://public@o123.ingest.de.sentry.io/4507',
    'http://public@localhost:9000/1',
    'https://public@sentry.example/path/42',
  ])('accepts %s', (dsn) => {
    expect(isSentryDsn(dsn)).toBe(true);
  });

  it.each([
    '',
    'not a url',
    'https://o123.ingest.sentry.io/4507',
    'https://public:secret@o123.ingest.sentry.io/4507',
    'https://public@o123.ingest.sentry.io/project',
    'https://public@o123.ingest.sentry.io/4507?x=1',
    'ftp://public@o123.ingest.sentry.io/4507',
  ])('refuses %s', (dsn) => {
    expect(isSentryDsn(dsn)).toBe(false);
  });
});

describe('ingestOriginOf', () => {
  it('gives the origin browsers send reports to', () => {
    expect(ingestOriginOf('https://public@o123.ingest.de.sentry.io/4507')).toBe(
      'https://o123.ingest.de.sentry.io',
    );
  });

  it('gives null for a value that is not a DSN', () => {
    expect(ingestOriginOf('https://example.com')).toBeNull();
  });
});
