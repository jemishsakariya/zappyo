/*
 * The before and after values of an audit entry as rows (P7-AD-06). The API removed every secret value
 * when it wrote the entry (`[removed]`), so a secret row says only that it changed.
 */

/** A JSON value as the contract gives it (`z.json()`). */
export type AuditJson =
  string | number | boolean | null | AuditJson[] | { [key: string]: AuditJson };

/** What the API stores in place of a secret value. */
export const REMOVED_SECRET = '[removed]';

export type DiffCell = { kind: 'missing' } | { kind: 'value'; text: string };

export type DiffRow =
  | { field: string; kind: 'secret' }
  | { field: string; kind: 'value'; before: DiffCell; after: DiffCell; changed: boolean };

function isRecord(value: AuditJson | undefined): value is { [key: string]: AuditJson } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A value as plain text: text as it is, numbers and true/false as words, lists and objects as JSON. */
export function jsonText(value: AuditJson): string {
  if (value === null) {
    return 'None';
  }
  if (typeof value === 'string') {
    return value === '' ? '(empty)' : value;
  }
  if (typeof value === 'number') {
    return value.toString();
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  return JSON.stringify(value, null, 2);
}

/** "Is enabled" for `isEnabled`, "Retry after seconds" for `retryAfterSeconds` or `retry_after_seconds`. */
export function fieldLabel(key: string): string {
  const words = key
    .replaceAll('_', ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function cellOf(value: AuditJson | undefined): DiffCell {
  return value === undefined ? { kind: 'missing' } : { kind: 'value', text: jsonText(value) };
}

function rowOf(
  field: string,
  before: AuditJson | undefined,
  after: AuditJson | undefined,
): DiffRow {
  if (before === REMOVED_SECRET || after === REMOVED_SECRET) {
    return { field, kind: 'secret' };
  }
  return {
    field,
    kind: 'value',
    before: cellOf(before),
    after: cellOf(after),
    changed: JSON.stringify(before) !== JSON.stringify(after),
  };
}

/**
 * The rows of a before and after pair. Two objects give one row per field (the before fields first, then
 * the new ones); anything else gives one "Value" row. Nothing on either side gives no rows.
 */
export function diffRows(before: AuditJson, after: AuditJson): DiffRow[] {
  if (before === null && after === null) {
    return [];
  }
  const beforeRecord = isRecord(before) ? before : null;
  const afterRecord = isRecord(after) ? after : null;
  if ((beforeRecord !== null || before === null) && (afterRecord !== null || after === null)) {
    const keys = [...Object.keys(beforeRecord ?? {})];
    for (const key of Object.keys(afterRecord ?? {})) {
      if (!keys.includes(key)) {
        keys.push(key);
      }
    }
    return keys.map((key) => rowOf(fieldLabel(key), beforeRecord?.[key], afterRecord?.[key]));
  }
  return [rowOf('Value', before ?? undefined, after ?? undefined)];
}
