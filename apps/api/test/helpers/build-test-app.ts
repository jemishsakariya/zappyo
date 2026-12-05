/**
 * Build the real app for a test, with a test config and a logger whose lines the test can read.
 * Requests go through `app.inject()`, so no network port is opened (kyp/backend/testing.md section 2).
 */
import { Writable } from 'node:stream';

import { z } from 'zod';

import { buildApp } from '../../src/app.js';
import type { ZappyoApp } from '../../src/common/http/app-types.js';
import { createLogger } from '../../src/common/logger/logger.js';
import { parseConfig } from '../../src/config/config.js';

const LogLineSchema = z.record(z.string(), z.unknown());
export type LogLine = z.infer<typeof LogLineSchema>;

export interface TestApp {
  app: ZappyoApp;
  /** Every log line the app wrote, parsed. */
  logLines: LogLine[];
}

export async function buildTestApp(environment: Record<string, string> = {}): Promise<TestApp> {
  const config = parseConfig({ NODE_ENV: 'test', LOG_LEVEL: 'info', ...environment });
  const logLines: LogLine[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, done) {
      logLines.push(LogLineSchema.parse(JSON.parse(chunk.toString())));
      done();
    },
  });
  const app = await buildApp({
    config,
    logger: createLogger({ level: config.log.level, destination }),
  });
  return { app, logLines };
}
