/**
 * Run several database changes as one unit (kyp/backend/conventions.md section 4). If the callback throws,
 * every change inside it is undone. Inside the callback: database work only — no HTTP, storage or queue calls.
 */
import type { DatabaseClient } from './client.js';
import type { Prisma } from './generated/prisma/client.js';

/** The client handed to a transaction callback. Repositories take it as their first argument. */
export type Transaction = Prisma.TransactionClient;

export interface TransactionOptions {
  /** Milliseconds the whole transaction may take. */
  timeoutMs?: number;
  /** Milliseconds to wait for a connection to start the transaction. */
  maxWaitMs?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

export function runInTransaction<Result>(
  database: DatabaseClient,
  callback: (transaction: Transaction) => Promise<Result>,
  { timeoutMs = 10_000, maxWaitMs = 5_000, isolationLevel }: TransactionOptions = {},
): Promise<Result> {
  return database.$transaction(callback, {
    timeout: timeoutMs,
    maxWait: maxWaitMs,
    ...(isolationLevel === undefined ? {} : { isolationLevel }),
  });
}
