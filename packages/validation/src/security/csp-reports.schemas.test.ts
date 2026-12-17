import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { CspReportsBodySchema, CspViolationSchema } from './csp-reports.schemas.js';

describe('CspReportsBodySchema', () => {
  it('accepts a report-uri report and drops the fields it does not read', () => {
    const parsed = CspReportsBodySchema.parse({
      'csp-report': {
        'document-uri': 'https://zappyo.games/search?q=x',
        'violated-directive': 'script-src-elem',
        'blocked-uri': 'https://evil.example/x.js',
        'original-policy': "default-src 'self'",
        'script-sample': 'alert(1)',
      },
    });

    expect(parsed).toEqual({
      'csp-report': {
        'document-uri': 'https://zappyo.games/search?q=x',
        'violated-directive': 'script-src-elem',
        'blocked-uri': 'https://evil.example/x.js',
      },
    });
  });

  it('accepts a list of Reporting API reports', () => {
    const parsed = CspReportsBodySchema.parse([
      {
        type: 'csp-violation',
        age: 3,
        url: 'https://zappyo.games/',
        user_agent: 'Mozilla/5.0',
        body: { documentURL: 'https://zappyo.games/', effectiveDirective: 'img-src', sample: '' },
      },
    ]);

    expect(parsed).toEqual([
      {
        type: 'csp-violation',
        url: 'https://zappyo.games/',
        body: { documentURL: 'https://zappyo.games/', effectiveDirective: 'img-src' },
      },
    ]);
  });

  it('refuses more reports than one delivery may carry, and other shapes', () => {
    const many = Array.from({ length: 21 }, () => ({ type: 'csp-violation' }));

    expect(CspReportsBodySchema.safeParse(many).success).toBe(false);
    expect(CspReportsBodySchema.safeParse({ hello: 'world' }).success).toBe(false);
    expect(CspReportsBodySchema.safeParse('text').success).toBe(false);
  });

  it('converts to JSON Schema, so the route docs keep working', () => {
    expect(() => z.toJSONSchema(CspReportsBodySchema, { io: 'input' })).not.toThrow();
    expect(() => z.toJSONSchema(CspViolationSchema)).not.toThrow();
  });
});
