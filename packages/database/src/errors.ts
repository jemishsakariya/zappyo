/**
 * Recognise the Prisma errors other code reacts to, so apps never import Prisma to check them.
 * P2002: a unique constraint failed. P2025: the record to change was not found.
 */
import { Prisma } from './generated/prisma/client.js';

export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export function isRecordNotFoundError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
}

/**
 * Prisma codes for a database that cannot answer: P1001 cannot reach the server, P1002 the server timed
 * out, P1008 an operation timed out, P1017 the server closed the connection, P2024 no connection was free
 * in time.
 */
const UNAVAILABLE_PRISMA_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024']);

/**
 * PostgreSQL codes (SQLSTATE) for the same: class 08 the connection failed, 53300 too many connections,
 * 57014 the statement was cancelled (its statement timeout ran out), 57P01–57P03 the server is shutting
 * down or starting.
 */
function isUnavailablePostgresCode(code: string): boolean {
  return code.startsWith('08') || ['53300', '57014', '57P01', '57P02', '57P03'].includes(code);
}

/** The node-postgres pool's error when no connection was free within its connection timeout. */
const POOL_TIMEOUT_MESSAGE = 'timeout exceeded when trying to connect';

function fieldOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}

/**
 * True when a query failed because the database could not answer in time or at all, not because of
 * the query: it timed out (statement timeout), no pooled connection was free, or the server is down.
 * The API answers these with `503 SERVICE_UNAVAILABLE` (P8-BE-07).
 */
export function isDatabaseUnavailableError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return true;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (UNAVAILABLE_PRISMA_CODES.has(error.code)) {
      return true;
    }
    // Raw queries and driver errors carry the driver adapter's cause.
    const cause = fieldOf(fieldOf(error.meta, 'driverAdapterError'), 'cause');
    const postgresCode = fieldOf(cause, 'originalCode');
    return (
      fieldOf(cause, 'kind') === 'DatabaseNotReachable' ||
      (typeof postgresCode === 'string' && isUnavailablePostgresCode(postgresCode))
    );
  }
  return error instanceof Error && error.message === POOL_TIMEOUT_MESSAGE;
}
