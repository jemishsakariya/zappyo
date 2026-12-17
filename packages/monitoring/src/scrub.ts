/**
 * The one scrubber every error report passes before it leaves a server or a browser (decision 0031 section
 * 5, BE-0040). It removes what must never reach the error tracker:
 *
 * - cookies, `authorization` and every request header not on a short allow list;
 * - query strings, in the request and in any text (`?a=b` becomes `?[query]`);
 * - request bodies and the request's environment;
 * - email addresses and IP addresses, wherever they appear in text;
 * - the value of every key that names a secret (`password`, `token`, `secret`, `cookie`, … — every key the
 *   API's logger redacts, and a few more), at any depth;
 * - the user, breadcrumbs and stack-frame variables, which the SDKs are also told not to collect.
 *
 * Pure and SDK-free, so it is tested alone and runs the same in Node.js and the browser.
 */
import type { ErrorEvent, Exception, StackFrame } from '@sentry/core';

/** What replaces a removed value. */
export const REMOVED = '[removed]';

/** The request headers an error report may keep: none of them identifies a person or holds a secret. */
export const ALLOWED_HEADERS = [
  'accept',
  'content-length',
  'content-type',
  'user-agent',
  'x-request-id',
] as const;

/**
 * Key parts whose values are always removed. A key matches when, lower-cased and without `-` and `_`, it
 * contains one of them: `set-cookie`, `accessToken`, `totpCode` and `X-API-Key` all match. The API's
 * logger redacts `authorization`, `cookie`, `set-cookie`, `password`, `token`, `secret` and `totpCode`
 * (`apps/api/src/common/logger/logger.ts`); its test checks each one is covered here.
 */
export const SENSITIVE_KEY_PARTS = [
  'authorization',
  'cookie',
  'password',
  'passwd',
  'token',
  'secret',
  'totp',
  'apikey',
  'session',
  'csrf',
  'credential',
  'privatekey',
  'email',
] as const;

/** Keys that are an address on their own; matched whole, so `zip` or `description` never match. */
const ADDRESS_KEYS: ReadonlySet<string> = new Set([
  'ip',
  'ipaddress',
  'remoteaddress',
  'remoteaddr',
  'xforwardedfor',
  'xrealip',
  'cfconnectingip',
  'clientip',
]);

/** How deep nested objects are scrubbed; anything deeper is dropped rather than sent unchecked. */
const MAX_DEPTH = 8;

const EMAIL_PATTERN = /[\w.%+-]+@[a-z\d.-]+\.[a-z]{2,}/gi;
const IPV4_PATTERN = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
/** Candidates only: `isIpv6` decides, so a time such as `08:24:25` is kept. */
const IPV6_CANDIDATE_PATTERN = /(?<![\w:])(?:[\da-f]{0,4}:){2,7}[\da-f]{0,4}(?![\w:])/gi;
/** A query string with at least one `name=value` pair, after a path or URL. */
const QUERY_PATTERN = /\?[^\s"'<>#]*=[^\s"'<>#]*/g;
/** `password=…`, `token: …` and the like written into a message. */
const SECRET_ASSIGNMENT_PATTERN =
  /\b(password|passwd|secret|token|authorization|cookie|api[_-]?key|session)(\s*[=:]\s*)(?:bearer\s+)?[^\s,;&"']+/gi;

function isIpv6(candidate: string): boolean {
  const colons = candidate.split(':').length - 1;
  return /[\da-f]/i.test(candidate) && (colons >= 3 || candidate.includes('::'));
}

/** `Password` / `x-api-key` → `password` / `xapikey`. */
function normalisedKey(key: string): string {
  return key.toLowerCase().replaceAll(/[-_\s]/g, '');
}

/** Whether a key's value is never kept, whatever it holds. */
export function isSensitiveKey(key: string): boolean {
  const normalised = normalisedKey(key);
  return (
    ADDRESS_KEYS.has(normalised) || SENSITIVE_KEY_PARTS.some((part) => normalised.includes(part))
  );
}

/** Removes email addresses, IP addresses, query strings and written-out secrets from a text. */
export function scrubText(text: string): string {
  return text
    .replaceAll(SECRET_ASSIGNMENT_PATTERN, `$1$2${REMOVED}`)
    .replaceAll(QUERY_PATTERN, '?[query]')
    .replaceAll(EMAIL_PATTERN, '[email]')
    .replaceAll(IPV4_PATTERN, '[ip]')
    .replaceAll(IPV6_CANDIDATE_PATTERN, (candidate) => (isIpv6(candidate) ? '[ip]' : candidate));
}

/**
 * A URL without its query string and fragment, and with no address or email left in its path. Text that
 * is not a URL is scrubbed as text.
 */
export function scrubUrl(url: string): string {
  const withoutQuery = url.split(/[?#]/, 1)[0] ?? '';
  return scrubText(withoutQuery);
}

/** Any value, scrubbed: sensitive keys removed at every depth, every string scrubbed as text. */
export function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    return scrubText(value);
  }
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  if (depth >= MAX_DEPTH) {
    return REMOVED;
  }
  if (Array.isArray(value)) {
    return value.map((item: unknown) => scrubValue(item, depth + 1));
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]: [string, unknown]) => [
      key,
      isSensitiveKey(key) ? REMOVED : scrubValue(item, depth + 1),
    ]),
  );
}

/** A record of strings or other values, scrubbed. */
function scrubRecord<Value>(record: Record<string, Value>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).map(([key, item]) => [
      key,
      isSensitiveKey(key) ? REMOVED : scrubValue(item),
    ]),
  );
}

/** Only the allowed headers, under their lower-case names, with their values scrubbed. */
export function scrubHeaders(headers: Readonly<Record<string, string>>): Record<string, string> {
  const allowed: ReadonlySet<string> = new Set(ALLOWED_HEADERS);
  return Object.fromEntries(
    Object.entries(headers)
      .map(([name, value]): [string, string] => [name.toLowerCase(), value])
      .filter(([name]) => allowed.has(name))
      .map(([name, value]) => [name, scrubText(value)]),
  );
}

function scrubFrame(frame: StackFrame): StackFrame {
  // Local variables can hold anything; the SDKs are told not to collect them, and none survive here.
  const { vars: _vars, ...rest } = frame;
  return rest;
}

function scrubException(exception: Exception): Exception {
  const scrubbed: Exception = { ...exception };
  if (exception.value !== undefined) {
    scrubbed.value = scrubText(exception.value);
  }
  if (exception.stacktrace?.frames !== undefined) {
    scrubbed.stacktrace = {
      ...exception.stacktrace,
      frames: exception.stacktrace.frames.map(scrubFrame),
    };
  }
  return scrubbed;
}

function scrubRequest(request: NonNullable<ErrorEvent['request']>): ErrorEvent['request'] {
  // Kept: the method, the URL without its query, and the allowed headers. Dropped: the query string,
  // cookies, body and environment (which holds the client's address).
  const scrubbed: NonNullable<ErrorEvent['request']> = {};
  if (request.method !== undefined) {
    scrubbed.method = request.method;
  }
  if (request.url !== undefined) {
    scrubbed.url = scrubUrl(request.url);
  }
  if (request.headers !== undefined) {
    scrubbed.headers = scrubHeaders(request.headers);
  }
  return scrubbed;
}

/** The tags, whose values are plain strings, numbers or booleans. */
function scrubTags(tags: NonNullable<ErrorEvent['tags']>): NonNullable<ErrorEvent['tags']> {
  return Object.fromEntries(
    Object.entries(tags).map(([key, value]) => {
      if (isSensitiveKey(key)) {
        return [key, REMOVED];
      }
      return [key, typeof value === 'string' ? scrubText(value) : value];
    }),
  );
}

/**
 * The event as it may leave: used as every SDK's `beforeSend`. It builds a new event and never changes the
 * one it is given.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const { user: _user, breadcrumbs: _breadcrumbs, request, ...rest } = event;
  const scrubbed: ErrorEvent = { ...rest };
  if (request !== undefined) {
    const scrubbedRequest = scrubRequest(request);
    if (scrubbedRequest !== undefined) {
      scrubbed.request = scrubbedRequest;
    }
  }
  if (event.message !== undefined) {
    scrubbed.message = scrubText(event.message);
  }
  if (event.logentry !== undefined) {
    scrubbed.logentry = {
      ...(event.logentry.message === undefined
        ? {}
        : { message: scrubText(event.logentry.message) }),
      ...(event.logentry.params === undefined
        ? {}
        : { params: event.logentry.params.map((param: unknown) => scrubValue(param)) }),
    };
  }
  if (event.exception?.values !== undefined) {
    scrubbed.exception = { ...event.exception, values: event.exception.values.map(scrubException) };
  }
  if (event.transaction !== undefined) {
    scrubbed.transaction = scrubUrl(event.transaction);
  }
  if (event.tags !== undefined) {
    scrubbed.tags = scrubTags(event.tags);
  }
  if (event.extra !== undefined) {
    scrubbed.extra = scrubRecord(event.extra);
  }
  if (event.contexts !== undefined) {
    scrubbed.contexts = scrubContexts(event.contexts);
  }
  return scrubbed;
}

function scrubContexts(
  contexts: NonNullable<ErrorEvent['contexts']>,
): NonNullable<ErrorEvent['contexts']> {
  return Object.fromEntries(
    Object.entries(contexts).map(([name, context]) => [
      name,
      context === undefined ? undefined : scrubRecord(context),
    ]),
  );
}
