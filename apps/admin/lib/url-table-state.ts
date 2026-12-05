import type { z } from 'zod';

/*
 * The table state in the URL (AD-0003): page, page size, sort, search and filters, with the same names as
 * the API list rules (kyp/api-design.md section 6). Pure functions, so the rules are tested without a
 * browser; the `useUrlTableState` hook wires them to the Next.js router.
 */

/** A list endpoint's query schema: `PaginationQuerySchema.extend({ … })`. */
export type ListQuerySchema = z.ZodObject<Record<string, z.ZodType>>;

/** Keys that are not filters. Every other key of the schema is a filter. */
const NON_FILTER_KEYS = new Set(['page', 'pageSize', 'sort', 'q']);

export function filterKeysOf(schema: ListQuerySchema): string[] {
  return Object.keys(schema.shape).filter((key) => !NON_FILTER_KEYS.has(key));
}

/** What a field is when the URL does not set it: its schema default, or nothing. */
function defaultOf(field: z.ZodType): unknown {
  const result = field.safeParse(undefined);
  return result.success ? result.data : undefined;
}

/** The raw value of a key in the query string: one string, several, or nothing. */
function rawValue(search: URLSearchParams, key: string): string | string[] | undefined {
  const values = search.getAll(key);
  if (values.length === 0) {
    return undefined;
  }
  return values.length === 1 ? values[0] : values;
}

/**
 * Reads the table state from a query string. Each key is checked on its own, so one bad value (a page of
 * `-3`, an unknown status) falls back to its default instead of breaking the whole screen.
 */
export function parseTableQuery<Schema extends ListQuerySchema>(
  schema: Schema,
  search: URLSearchParams,
): z.output<Schema> {
  const values: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    const parsed = field.safeParse(rawValue(search, key));
    const value = parsed.success ? parsed.data : defaultOf(field);
    if (value !== undefined) {
      values[key] = value;
    }
  }
  const whole = schema.safeParse(values);
  return whole.success ? whole.data : schema.parse({});
}

/** A plain value (text, number, true/false) as URL text. */
export function urlValueText(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return value.toString();
  }
  return JSON.stringify(value);
}

/** `value` as it is written in the URL, or `null` when it is the default and is left out. */
function urlText(field: z.ZodType, value: unknown): string[] | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const fallback = defaultOf(field);
  if (fallback !== undefined && urlValueText(fallback) === urlValueText(value)) {
    return null;
  }
  return Array.isArray(value) ? value.map(urlValueText) : [urlValueText(value)];
}

/**
 * The query string for `values`. Keys outside the schema in `current` are kept; default values are left
 * out to keep links short.
 */
export function tableQueryToSearch(
  schema: ListQuerySchema,
  values: Readonly<Record<string, unknown>>,
  current: URLSearchParams = new URLSearchParams(),
): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const [key, field] of Object.entries(schema.shape)) {
    next.delete(key);
    for (const text of urlText(field, values[key]) ?? []) {
      next.append(key, text);
    }
  }
  return next;
}

/**
 * A value typed into the URL by a control (a filter select, the search box), checked by its field. An
 * empty or invalid value means "no filter".
 */
export function checkedValue(schema: ListQuerySchema, key: string, raw: string | null): unknown {
  const field = schema.shape[key];
  if (field === undefined || raw === null || raw.trim() === '') {
    return undefined;
  }
  const parsed = field.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}
