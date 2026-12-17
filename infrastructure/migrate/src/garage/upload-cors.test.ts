import { readFileSync } from 'node:fs';
import path from 'node:path';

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

describe('.env.example', () => {
  it('lets the admin panel’s, the website’s and the end-to-end scenarios’ browser tests upload', () => {
    const example = readFileSync(
      path.resolve(import.meta.dirname, '../../../../.env.example'),
      'utf8',
    );
    const line = example
      .split('\n')
      .find((entry) => entry.startsWith('STORAGE_UPLOAD_TEST_ORIGINS='));
    expect(originsFromList(line?.slice('STORAGE_UPLOAD_TEST_ORIGINS='.length))).toEqual([
      'http://localhost:3101',
      'http://localhost:3100',
      'http://localhost:3102',
    ]);
  });
});
