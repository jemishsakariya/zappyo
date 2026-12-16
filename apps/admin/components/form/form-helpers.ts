import { MediaAssetSummarySchema, ValidationIssueSchema } from '@zappyo/validation';
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form';
import { z } from 'zod';

import { ApiError, isApiError, type ApiErrorCode } from '@/services/api-error';

/*
 * The plain logic behind the form building blocks (kyp/adminpanel/conventions.md section 3), kept out of
 * the components so it can be tested on its own.
 */

const IssuesSchema = z.array(ValidationIssueSchema);

/** The API names a body field `body.title`; the form calls it `title`. */
function fieldPathOf(apiPath: string): string {
  return apiPath.replace(/^body\./, '');
}

/**
 * Puts the field errors of a `400 VALIDATION_ERROR` on the fields they belong to and focuses the first.
 * Returns `false` when no issue matched a field of this form, so the caller shows the general error
 * banner instead.
 */
export function applyServerErrors<Values extends FieldValues, Output extends FieldValues>(
  form: UseFormReturn<Values, unknown, Output>,
  details: unknown,
): boolean {
  const parsed = IssuesSchema.safeParse(details);
  if (!parsed.success) {
    return false;
  }
  const known = new Set(Object.keys(form.getValues()));
  // A path that starts with one of the form's own value names is one of its fields.
  const isFieldPath = (path: string): path is Path<Values> => known.has(path.split('.')[0] ?? '');
  let placed = 0;
  for (const issue of parsed.data) {
    const path = fieldPathOf(issue.path);
    if (!isFieldPath(path)) {
      continue;
    }
    form.setError(path, { type: 'server', message: issue.message }, { shouldFocus: placed === 0 });
    placed += 1;
  }
  return placed > 0;
}

export type ChangedField = { label: string; value: string };

/** A value as an admin reads it. */
export function readableValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '(empty)';
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'bigint') {
    return value.toString();
  }
  const image = MediaAssetSummarySchema.safeParse(value);
  if (image.success) {
    return image.data.altText === '' ? 'An image' : `Image: ${image.data.altText}`;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? '(empty)' : value.map(readableValue).join(', ');
  }
  // A chosen item by its name: a tag (`{ id, slug, name }`).
  if (typeof value === 'object' && 'name' in value && typeof value.name === 'string') {
    return value.name;
  }
  return JSON.stringify(value);
}

/** Writes a field's value for people, or `undefined` to leave it to `readableValue`. */
export type ValueText = (name: string, value: unknown) => string | undefined;

/** The fields the admin changed, with their labels and new values, for the stale-update dialog. */
export function changedFields<Values extends FieldValues, Output extends FieldValues>(
  form: UseFormReturn<Values, unknown, Output>,
  labels: Readonly<Record<string, string>>,
  valueText?: ValueText,
): ChangedField[] {
  const values: Record<string, unknown> = form.getValues();
  return Object.keys(form.formState.dirtyFields).map((name) => ({
    label: labels[name] ?? name,
    value: valueText?.(name, values[name]) ?? readableValue(values[name]),
  }));
}

/** The changed fields as plain text to paste somewhere safe: one "Label: value" line each. */
export function changesAsText(changes: readonly ChangedField[]): string {
  return changes.map((change) => `${change.label}: ${change.value}`).join('\n');
}

function twoDigits(value: number): string {
  return value.toString().padStart(2, '0');
}

/** An ISO time from the API as the `datetime-local` input shows it, in the admin's own time zone. */
export function toLocalInputValue(iso: string | null | undefined): string {
  if (iso === null || iso === undefined || iso === '') {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return `${String(date.getFullYear())}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}T${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

/** What the `datetime-local` input holds, as the ISO time the API takes; `null` when empty or not a date. */
export function fromLocalInputValue(local: string): string | null {
  if (local === '') {
    return null;
  }
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** The id of the input of a field, from its name (`seo.title` → `field-seo-title`). */
export function fieldId(name: string): string {
  return `field-${name.replace(/[^A-Za-z0-9_-]/g, '-')}`;
}

/**
 * The API answers a name or email that is already used with `409 ALREADY_EXISTS` (a slug with
 * `409 SLUG_TAKEN`). That belongs on one field, so it is passed on as a field error the form places there.
 * Any other error is left as it is.
 */
export function conflictAsFieldError(
  error: unknown,
  field: string,
  code: ApiErrorCode = 'ALREADY_EXISTS',
): unknown {
  if (!isApiError(error, code)) {
    return error;
  }
  return new ApiError({
    status: error.status,
    code: 'VALIDATION_ERROR',
    message: error.message,
    requestId: error.requestId,
    details: [{ path: `body.${field}`, message: error.message }],
  });
}

/**
 * Thrown from `onSave` when the admin declined a confirm the save needed (blocking the whole site in
 * robots.txt, for example): the form keeps its changes, with no error banner and no toast.
 */
export class SaveCancelledError extends Error {
  constructor() {
    super('The save was cancelled.');
    this.name = 'SaveCancelledError';
  }
}
