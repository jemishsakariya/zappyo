import { describe, expect, it } from 'vitest';

import { originsFromList, quarantineCorsRules } from './upload-cors.js';

describe('quarantineCorsRules', () => {
  it('allows only PUT from the admin panel and the website, and exposes the ETag', () => {
    expect(
      quarantineCorsRules({
        adminOrigin: 'http://localhost:3001',
        webOrigin: 'http://localhost:3000',
      }),
    ).toEqual([
      {
        allowedOrigins: ['http://localhost:3001', 'http://localhost:3000'],
        allowedMethods: ['PUT'],
        allowedHeaders: ['content-type'],
        exposeHeaders: ['ETag'],
        maxAgeSeconds: 3600,
      },
    ]);
  });

  it('also allows the browser-test origins, each once', () => {
    const [rule] = quarantineCorsRules({
      adminOrigin: 'http://localhost:3001',
      webOrigin: 'http://localhost:3000',
      testOrigins: ['http://localhost:3101', 'http://localhost:3001'],
    });
    expect(rule?.allowedOrigins).toEqual([
      'http://localhost:3001',
      'http://localhost:3000',
      'http://localhost:3101',
    ]);
  });
});

describe('originsFromList', () => {
  it('reads origins separated by commas, and nothing from an empty value', () => {
    expect(originsFromList(' http://localhost:3100, http://localhost:3101 ,')).toEqual([
      'http://localhost:3100',
      'http://localhost:3101',
    ]);
    expect(originsFromList('')).toEqual([]);
    expect(originsFromList(undefined)).toEqual([]);
  });

  it.each(['localhost:3101', 'http://localhost:3101/', 'ftp://localhost', 'http://x.test/path'])(
    'refuses %s, which is not a bare origin',
    (value) => {
      expect(() => originsFromList(value)).toThrow('STORAGE_UPLOAD_TEST_ORIGINS');
    },
  );
});
