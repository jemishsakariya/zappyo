import { Writable } from 'node:stream';

import { isSensitiveKey } from '@zappyo/monitoring';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createLogger, REDACTED_KEYS, REDACTED_VALUE } from './logger.js';

const LogLineSchema = z.record(z.string(), z.unknown());

/** A logger that writes into an array, so a test can read every line. */
function captureLogger() {
  const lines: Array<Record<string, unknown>> = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(LogLineSchema.parse(JSON.parse(chunk.toString())));
      done();
    },
  });
  return { logger: createLogger({ level: 'info', destination }), lines };
}

describe('createLogger redaction', () => {
  it.each(['password', 'token', 'secret', 'totpCode', 'authorization', 'cookie'])(
    'hides %s at the top level and when nested',
    (key) => {
      const { logger, lines } = captureLogger();

      logger.info(
        { [key]: 'visible?', body: { [key]: 'visible?' }, req: { headers: { [key]: 'visible?' } } },
        'x',
      );

      expect(JSON.stringify(lines[0])).not.toContain('visible?');
      expect(lines[0]?.[key]).toBe(REDACTED_VALUE);
    },
  );

  it('hides the set-cookie response header', () => {
    const { logger, lines } = captureLogger();

    logger.info({ res: { headers: { 'set-cookie': 'session=abc' } } }, 'x');

    expect(JSON.stringify(lines[0])).not.toContain('session=abc');
  });

  it('keeps ordinary fields', () => {
    const { logger, lines } = captureLogger();

    logger.info({ gameId: 'g1' }, 'build activated');

    expect(lines[0]).toMatchObject({
      gameId: 'g1',
      msg: 'build activated',
      level: 'info',
      service: 'api',
    });
  });
});

describe('the redacted keys and the error tracker', () => {
  it('has every key the logger redacts removed from error reports too (decision 0031 section 5)', () => {
    for (const key of REDACTED_KEYS) {
      expect(isSensitiveKey(key), key).toBe(true);
    }
  });
});
