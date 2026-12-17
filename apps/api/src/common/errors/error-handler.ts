/**
 * The one central error handler (kyp/backend/conventions.md section 3). Every error, from anywhere,
 * leaves the API as the documented error body; unknown errors never show their real message.
 */
import {
  isDatabaseUnavailableError,
  isRecordNotFoundError,
  isUniqueConstraintError,
} from '@zappyo/database';
import type { ErrorBody, ErrorCode, ValidationIssue } from '@zappyo/validation';
import type { FastifyError, FastifyInstance, FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { ZodError } from 'zod';

import { AppError, RateLimitedError, ServiceUnavailableError } from './app-errors.js';

export interface ErrorResponse {
  statusCode: number;
  body: ErrorBody;
  headers: Record<string, string>;
  /** True when the error is our bug: it is logged at `error` level with the real cause. */
  isUnexpected: boolean;
}

const GENERIC_MESSAGES = {
  internal: 'Something went wrong on our side. Please try again.',
  validation: 'The request is not valid.',
  unreadable: 'The request could not be read.',
  tooLarge: 'The request is too large.',
  alreadyExists: 'This already exists.',
  notFound: 'Not found.',
  routeNotFound: 'This address does not exist.',
  busy: 'The service is busy. Please try again in a moment.',
} as const;

/** Seconds a client waits before trying again after the database could not answer. */
const DATABASE_RETRY_AFTER_SECONDS = 5;

function respond(
  statusCode: number,
  code: ErrorCode,
  message: string,
  requestId: string,
  options: { details?: unknown; headers?: Record<string, string>; isUnexpected?: boolean } = {},
): ErrorResponse {
  const error: ErrorBody['error'] = { code, message, requestId };
  if (options.details !== undefined) {
    error.details = options.details;
  }
  return {
    statusCode,
    body: { error },
    headers: options.headers ?? {},
    isUnexpected: options.isUnexpected ?? false,
  };
}

/** "body" + "/title/0" → "body.title.0". */
function joinPath(source: string | undefined, path: ReadonlyArray<PropertyKey>): string {
  return [source, ...path.map(String)]
    .filter((part) => part !== undefined && part !== '')
    .join('.');
}

function isFastifyClientError(error: unknown): error is FastifyError {
  return (
    error instanceof Error &&
    'statusCode' in error &&
    typeof error.statusCode === 'number' &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  );
}

/** Turn any thrown value into the response to send. Pure, so every branch is unit-tested. */
export function toErrorResponse(error: unknown, requestId: string): ErrorResponse {
  if (error instanceof RateLimitedError) {
    return respond(error.statusCode, error.code, error.message, requestId, {
      headers: { 'retry-after': String(error.retryAfterSeconds) },
    });
  }
  if (error instanceof ServiceUnavailableError && error.retryAfterSeconds !== undefined) {
    return respond(error.statusCode, error.code, error.message, requestId, {
      details: error.details,
      headers: { 'retry-after': String(error.retryAfterSeconds) },
    });
  }
  if (error instanceof AppError) {
    return respond(error.statusCode, error.code, error.message, requestId, {
      details: error.details,
    });
  }
  if (hasZodFastifySchemaValidationErrors(error)) {
    const details: ValidationIssue[] = error.validation.map((issue) => ({
      path: joinPath(error.validationContext, issue.instancePath.split('/')),
      message: issue.message ?? 'Invalid value.',
    }));
    return respond(400, 'VALIDATION_ERROR', GENERIC_MESSAGES.validation, requestId, { details });
  }
  if (error instanceof ZodError) {
    const details: ValidationIssue[] = error.issues.map((issue) => ({
      path: joinPath(undefined, issue.path),
      message: issue.message,
    }));
    return respond(400, 'VALIDATION_ERROR', GENERIC_MESSAGES.validation, requestId, { details });
  }
  if (isDatabaseUnavailableError(error)) {
    // A query ran past its statement timeout, no pooled connection was free, or the database is down
    // (P8-BE-07). The cause is logged at `warn`; the client gets a clean 503 it may retry.
    return respond(503, 'SERVICE_UNAVAILABLE', GENERIC_MESSAGES.busy, requestId, {
      headers: { 'retry-after': String(DATABASE_RETRY_AFTER_SECONDS) },
    });
  }
  if (isUniqueConstraintError(error)) {
    return respond(409, 'ALREADY_EXISTS', GENERIC_MESSAGES.alreadyExists, requestId);
  }
  if (isRecordNotFoundError(error)) {
    return respond(404, 'NOT_FOUND', GENERIC_MESSAGES.notFound, requestId);
  }
  if (isFastifyClientError(error)) {
    // Fastify's own refusals: a body that is not JSON, an unsupported content type, a body too large.
    return error.statusCode === 413
      ? respond(413, 'PAYLOAD_TOO_LARGE', GENERIC_MESSAGES.tooLarge, requestId)
      : respond(
          error.statusCode ?? 400,
          'VALIDATION_ERROR',
          GENERIC_MESSAGES.unreadable,
          requestId,
        );
  }
  return respond(500, 'INTERNAL_ERROR', GENERIC_MESSAGES.internal, requestId, {
    isUnexpected: true,
  });
}

function logError(request: FastifyRequest, error: unknown, response: ErrorResponse): void {
  if (response.isUnexpected) {
    request.log.error({ err: error }, 'unexpected error');
  } else if (response.statusCode >= 500) {
    request.log.warn({ err: error, code: response.body.error.code }, 'request failed');
  } else {
    request.log.info({ code: response.body.error.code }, 'request refused');
  }
}

/** Install the error handler and the "no such route" handler on the app. */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    const response = toErrorResponse(error, request.id);
    logError(request, error, response);
    return reply
      .code(response.statusCode)
      .headers({ ...response.headers, 'cache-control': 'no-store' })
      .send(response.body);
  });

  app.setNotFoundHandler((request, reply) => {
    const response = respond(404, 'ROUTE_NOT_FOUND', GENERIC_MESSAGES.routeNotFound, request.id);
    return reply.code(404).header('cache-control', 'no-store').send(response.body);
  });
}
