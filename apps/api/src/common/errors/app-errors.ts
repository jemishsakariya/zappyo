/**
 * The typed errors services throw (kyp/backend/conventions.md section 3). The central error handler turns
 * each one into the standard error body. Never throw a plain `Error` for an expected situation.
 */
import type { ErrorCode } from '@zappyo/validation';

export abstract class AppError extends Error {
  abstract readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details: unknown;

  /** `message` must be safe to show to a user. */
  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  readonly statusCode = 400;
}

export class UnauthenticatedError extends AppError {
  readonly statusCode = 401;
}

export class ForbiddenError extends AppError {
  readonly statusCode = 403;
}

export class NotFoundError extends AppError {
  readonly statusCode = 404;
}

export class ConflictError extends AppError {
  readonly statusCode = 409;
}

export class PayloadTooLargeError extends AppError {
  readonly statusCode = 413;
}

export class BusinessRuleError extends AppError {
  readonly statusCode = 422;
}

export class RateLimitedError extends AppError {
  readonly statusCode = 429;
  /** Seconds until the client may try again; sent as the `Retry-After` header. */
  readonly retryAfterSeconds: number;

  constructor(
    retryAfterSeconds: number,
    message = 'Too many requests. Please wait and try again.',
    code: ErrorCode = 'RATE_LIMITED',
  ) {
    super(code, message);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ServiceUnavailableError extends AppError {
  readonly statusCode = 503;
  /** Seconds until the client may try again; sent as the `Retry-After` header when set. */
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: ErrorCode,
    message: string,
    options: { details?: unknown; retryAfterSeconds?: number } = {},
  ) {
    super(code, message, options.details);
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}
