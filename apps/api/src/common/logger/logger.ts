/**
 * The shared Pino logger (kyp/backend/conventions.md section 7).
 * Inside a request, use `request.log`: it is a child of this logger that carries the request id.
 */
import { pino, type DestinationStream, type Logger } from 'pino';

import type { LogLevel } from '../../config/config.js';

import { requestLogValue } from './request-log.js';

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
      base: { service: 'api' },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: REDACTED_PATHS, censor: REDACTED_VALUE },
      // Fastify's request log without the client's address or the query string (P8-BE-04).
      serializers: { req: requestLogValue },
    },
    destination,
  );
}
