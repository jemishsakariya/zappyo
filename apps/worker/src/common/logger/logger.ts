/**
 * The shared Pino logger (kyp/backend/conventions.md section 7).
 * Inside a job, use the job's logger: a child of this one that carries jobId, jobName and requestId.
 */
import { pino, type DestinationStream, type Logger } from 'pino';

import type { LogLevel } from '../../config/config.js';

/** Keys whose values never reach a log line, wherever they appear. */
export const REDACTED_KEYS = [
  'authorization',
  'cookie',
  'set-cookie',
  'password',
  'token',
  'secret',
  'totpCode',
] as const;

export const REDACTED_VALUE = '[REDACTED]';

/** Pino path syntax: plain keys as `key`, keys with a hyphen as `["key"]`. */
function pathOf(prefix: string, key: string): string {
  const isPlain = /^[A-Za-z_$][\w$]*$/.test(key);
  if (isPlain) {
    return prefix === '' ? key : `${prefix}.${key}`;
  }
  return `${prefix}["${key}"]`;
}

/** Each key at the top level and up to three levels deep, for example `req.headers.cookie`. */
export const REDACTED_PATHS: string[] = REDACTED_KEYS.flatMap((key) => [
  pathOf('', key),
  pathOf('*', key),
  pathOf('*.*', key),
  pathOf('*.*.*', key),
]);

export interface LoggerOptions {
  level: LogLevel;
  /** Where log lines go. Standard output when left out; tests pass a stream to read them. */
  destination?: DestinationStream;
}

export function createLogger({ level, destination }: LoggerOptions): Logger {
  return pino(
    {
      level,
      base: { service: 'worker' },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: REDACTED_PATHS, censor: REDACTED_VALUE },
    },
    destination,
  );
}
