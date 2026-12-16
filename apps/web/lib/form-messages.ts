import { ValidationIssueSchema, type ValidationIssue } from '@zappyo/validation';
import { z } from 'zod';

import { ApiError, ApiNetworkError, ApiRateLimitedError } from '@/services/api-errors';

/*
 * The words a form shows when the API refuses it (account pages, the contact form, game reports). They
 * switch on the error code, never on the API's own text.
 */

export const OFFLINE_MESSAGE = 'We could not reach Zappyo. Check your connection and try again.';
export const GENERIC_MESSAGE = 'Something went wrong. Please try again.';
export const BOT_CHECK_REFUSED_MESSAGE =
  'The security check did not pass. It runs again: wait for it, then try again.';
export const BOT_CHECK_UNCONFIRMED_MESSAGE =
  'The security check could not be confirmed just now. Please try again in a moment.';
/** Said when the form is sent before the bot check gave its token. */
export const BOT_CHECK_PENDING_MESSAGE = 'Wait for the security check to finish, then try again.';
const STILL_SENDING_MESSAGE = 'Your last try is still being sent. Wait a moment, then try again.';
const CHECK_FIELDS_MESSAGE = 'Some fields need a change. Check the messages below.';

const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;

/** "3 minutes", "1 hour", "24 hours": the wait, rounded up, at least one minute. */
export function waitText(retryAfterSeconds: number | null): string {
  const minutes = Math.max(
    1,
    Math.ceil((retryAfterSeconds ?? SECONDS_PER_MINUTE) / SECONDS_PER_MINUTE),
  );
  if (minutes < MINUTES_PER_HOUR) {
    return `${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}`;
  }
  const hours = Math.ceil(minutes / MINUTES_PER_HOUR);
  return `${String(hours)} ${hours === 1 ? 'hour' : 'hours'}`;
}

/** "Too many tries. Try again in N minutes." — from the `Retry-After` of a `429`. */
export function tooManyTriesMessage(retryAfterSeconds: number | null): string {
  return `Too many tries. Try again in ${waitText(retryAfterSeconds)}.`;
}

/**
 * The message for a refused send of a public form (contact, game report). A `400` with field problems
 * says to look at the fields; the form shows each problem next to its field (`fieldIssuesOf`).
 */
export function publicFormErrorMessage(error: unknown): string {
  if (error instanceof ApiNetworkError) {
    return OFFLINE_MESSAGE;
  }
  if (error instanceof ApiRateLimitedError) {
    return tooManyTriesMessage(error.retryAfterSeconds);
  }
  if (!(error instanceof ApiError)) {
    return GENERIC_MESSAGE;
  }
  switch (error.code) {
    case 'BOT_CHECK_FAILED':
      return BOT_CHECK_REFUSED_MESSAGE;
    case 'BOT_CHECK_UNAVAILABLE':
      return BOT_CHECK_UNCONFIRMED_MESSAGE;
    case 'IDEMPOTENCY_KEY_IN_PROGRESS':
      return STILL_SENDING_MESSAGE;
    case 'VALIDATION_ERROR':
      return CHECK_FIELDS_MESSAGE;
    default:
      return GENERIC_MESSAGE;
  }
}

/** Whether the API refused the bot-check token: the widget must run again before the next send. */
export function isBotCheckRefusal(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === 'BOT_CHECK_FAILED' || error.code === 'BOT_CHECK_UNAVAILABLE')
  );
}

const IssuesSchema = z.array(ValidationIssueSchema);

/**
 * The field problems of a `400`, with the body's own field names: the API names a field `body.email` when
 * its schema refused it and `inquiryType` when a rule did.
 */
export function fieldIssuesOf(error: unknown): ValidationIssue[] {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') {
    return [];
  }
  const parsed = IssuesSchema.safeParse(error.details);
  if (!parsed.success) {
    return [];
  }
  return parsed.data.map((issue) => ({ ...issue, path: issue.path.replace(/^body\./, '') }));
}
