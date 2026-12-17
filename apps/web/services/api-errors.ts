import { ErrorBodySchema, type ErrorCode } from '@zappyo/validation';

/*
 * Typed errors for API calls (kyp/api-design.md sections 4 and 5). Code that calls a service can catch a
 * class (`ApiNotFoundError`) or switch on `code`, never on the message.
 */

type ApiErrorFields = {
  status: number;
  /** The API's stable error code; `null` when the answer was not an API error body (a proxy page). */
  code: ErrorCode | null;
  message: string;
  /** For logs and support. From the body, or from the `X-Request-Id` header. */
  requestId: string | null;
  details: unknown;
  /** From the `Retry-After` header, for 429 and 503. */
  retryAfterSeconds: number | null;
};

/** The API answered with an error status. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | null;
  readonly requestId: string | null;
  readonly details: unknown;
  readonly retryAfterSeconds: number | null;

  constructor(fields: ApiErrorFields) {
    super(fields.message);
    this.name = new.target.name;
    this.status = fields.status;
    this.code = fields.code;
    this.requestId = fields.requestId;
    this.details = fields.details;
    this.retryAfterSeconds = fields.retryAfterSeconds;
  }
}

/** 400: the request failed validation. `details` lists `{ path, message }`. */
export class ApiValidationError extends ApiError {}
/** 401: not logged in, or the session expired. */
export class ApiUnauthenticatedError extends ApiError {}
/** 403: not allowed, the CSRF check failed, or an admin switched the feature off (`FEATURE_DISABLED`). */
export class ApiForbiddenError extends ApiError {}
/** 404: does not exist, or is not visible. */
export class ApiNotFoundError extends ApiError {}
/** 409: conflicts with the current state. */
export class ApiConflictError extends ApiError {}
/** 429: too many requests; wait `retryAfterSeconds`. */
export class ApiRateLimitedError extends ApiError {}
/** 503: a dependency is down, or maintenance mode is on (`code === 'MAINTENANCE_MODE'`). */
export class ApiUnavailableError extends ApiError {}
/** Any other 5xx: our bug. */
export class ApiServerError extends ApiError {}

/**
 * Whether the API refused because an admin switched the feature off (decision 0030 section 7): votes,
 * favorites or game reports. The page may have been drawn before the switch, so its controls still show.
 */
export function isFeatureDisabled(error: unknown): boolean {
  return error instanceof ApiForbiddenError && error.code === 'FEATURE_DISABLED';
}

/** The API answered with data that does not match the shared schema: a contract bug we want to see. */
export class ApiContractError extends Error {
  readonly path: string;
  readonly requestId: string | null;
  readonly issues: readonly string[];

  constructor(path: string, requestId: string | null, issues: readonly string[]) {
    super(`The API answer for ${path} does not match its schema: ${issues.join('; ')}`);
    this.name = 'ApiContractError';
    this.path = path;
    this.requestId = requestId;
    this.issues = issues;
  }
}

/** The API could not be reached, or did not answer in time. */
export class ApiNetworkError extends Error {
  readonly path: string;

  constructor(path: string, options: { cause: unknown }) {
    super(`Could not reach the API for ${path}.`, options);
    this.name = 'ApiNetworkError';
    this.path = path;
  }
}

const ERROR_CLASSES: Partial<Record<number, typeof ApiError>> = {
  400: ApiValidationError,
  401: ApiUnauthenticatedError,
  403: ApiForbiddenError,
  404: ApiNotFoundError,
  409: ApiConflictError,
  429: ApiRateLimitedError,
  503: ApiUnavailableError,
};

function errorClassFor(status: number): typeof ApiError {
  const known = ERROR_CLASSES[status];
  if (known !== undefined) {
    return known;
  }
  return status >= 500 ? ApiServerError : ApiError;
}

/** `Retry-After` in seconds; the HTTP-date form is not used by our API. */
function parseRetryAfter(value: string | null): number | null {
  if (value === null) {
    return null;
  }
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/** Builds the typed error for an error response. `body` is the parsed JSON, or `undefined`. */
export function apiErrorFromResponse(status: number, headers: Headers, body: unknown): ApiError {
  const parsed = ErrorBodySchema.safeParse(body);
  const ErrorClass = errorClassFor(status);
  const headerRequestId = headers.get('x-request-id');
  const retryAfterSeconds = parseRetryAfter(headers.get('retry-after'));

  if (parsed.success) {
    const { code, message, details, requestId } = parsed.data.error;
    return new ErrorClass({ status, code, message, requestId, details, retryAfterSeconds });
  }
  return new ErrorClass({
    status,
    code: null,
    message: `The API answered ${status}.`,
    requestId: headerRequestId,
    details: undefined,
    retryAfterSeconds,
  });
}
