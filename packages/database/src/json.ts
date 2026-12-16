/**
 * Writing a JSON object into a nullable `jsonb` column. Prisma refuses a plain `null` there (it cannot tell an
 * SQL `NULL` from the JSON value `null`), and its input type does not accept `unknown` values, so
 * `jsonColumnValue` checks the value really is JSON and returns what Prisma takes: the value, or `DbNull`
 * (the column is empty).
 */
import {
  DbNull,
  type InputJsonObject,
  type InputJsonValue,
} from './generated/prisma/internal/prismaNamespace.js';

/** A JSON object as code reads it back from a column. */
export type JsonObject = Record<string, unknown>;

export class NotJsonError extends Error {
  constructor(where: string) {
    super(`The value at ${where} is not JSON.`);
    this.name = 'NotJsonError';
  }
}

function toInputJson(value: unknown, where: string): InputJsonValue | null {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new NotJsonError(where);
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item: unknown, index) => toInputJson(item, `${where}[${index}]`));
  }
  if (typeof value === 'object') {
    return toInputJsonObject(Object.entries(value), where);
  }
  throw new NotJsonError(where);
}

function toInputJsonObject(entries: Array<[string, unknown]>, where: string): InputJsonObject {
  return Object.fromEntries(
    entries
      // JSON has no `undefined`: such keys are left out, as `JSON.stringify` does.
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, toInputJson(value, `${where}.${key}`)]),
  );
}

/** The write value of a nullable JSON column holding an object, or nothing. */
export function jsonColumnValue(value: JsonObject | null): InputJsonObject | typeof DbNull {
  return value === null ? DbNull : toInputJsonObject(Object.entries(value), '$');
}
