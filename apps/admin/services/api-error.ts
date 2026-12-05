import { ErrorBodySchema, type ErrorCode } from '@zappyo/validation';

/*
 * The one error type of the admin API client (kyp/adminpanel/conventions.md section 1). The UI switches on
 * `code`, never on `message`.
 */

/**
 * Codes the client adds for failures that never reached an API error body: the network failed, or the
 * answer was not what the shared schema says (a proxy error page, a contract bug).
 */
export type ClientErrorCode = 'NETWORK_ERROR' | 'UNEXPECTED_RESPONSE';

export type ApiErrorCode = ErrorCode | ClientErrorCode;

type ApiErrorFields = {
  /** The HTTP status; `0` when no answer arrived. */
  status: number;
  code: ApiErrorCode;
  /** Safe to show: the API's plain message, or a generic sentence for client-side failures. */
  message: string;
  /** For support: from the error body, or the `X-Request-Id` header. */
  requestId: string | null;
  /** For `VALIDATION_ERROR`, a list of `{ path, message }`. */
  details?: unknown;
  /** From the `Retry-After` header (429 and 503). */
  retryAfterSeconds?: number | null;
};

/** A failed call to the API. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly requestId: string | null;
  readonly details: unknown;
  readonly retryAfterSeconds: number | null;

  constructor(fields: ApiErrorFields) {
    super(fields.message);
    this.name = 'ApiError';
    this.status = fields.status;
    this.code = fields.code;
    this.requestId = fields.requestId;
    this.details = fields.details;
    this.retryAfterSeconds = fields.retryAfterSeconds ?? null;
  }
}

/** True when `error` is an `ApiError` with this code. */
export function isApiError(error: unknown, code?: ApiErrorCode): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

const UNEXPECTED_MESSAGE = 'Something went wrong on our side. Please try again.';

function retryAfterOf(response: Response): number | null {
  const header = response.headers.get('retry-after');
  if (header === null) {
    return null;
  }
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/**
 * Turns an error response into an `ApiError`. A body that is not the standard error shape (HTML from a
 * proxy, empty, cut off) still gives a safe error with a generic message and the request id header.
 */
export async function apiErrorFromResponse(response: Response): Promise<ApiError> {
  const headerRequestId = response.headers.get('x-request-id');
  const body: unknown = await response.json().catch(() => null);
  const parsed = ErrorBodySchema.safeParse(body);
  if (!parsed.success) {
    return new ApiError({
      status: response.status,
      code: 'UNEXPECTED_RESPONSE',
      message: UNEXPECTED_MESSAGE,
      requestId: headerRequestId,
      retryAfterSeconds: retryAfterOf(response),
    });
  }
  const { error } = parsed.data;
  return new ApiError({
    status: response.status,
    code: error.code,
    message: error.message,
    requestId: error.requestId,
    details: error.details,
    retryAfterSeconds: retryAfterOf(response),
  });
}

/** The answer arrived but does not match the shared schema. */
export function unexpectedResponseError(response: Response): ApiError {
  return new ApiError({
    status: response.status,
    code: 'UNEXPECTED_RESPONSE',
    message: UNEXPECTED_MESSAGE,
    requestId: response.headers.get('x-request-id'),
  });
}

/** No answer arrived: offline, DNS, connection reset. */
export function networkError(): ApiError {
  return new ApiError({
    status: 0,
    code: 'NETWORK_ERROR',
    message: 'Could not reach the server. Check your connection and try again.',
    requestId: null,
  });
}
