import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
  RateLimitedError,
  ServiceUnavailableError,
  UnauthenticatedError,
  ValidationError,
} from './app-errors.js';
import { toErrorResponse } from './error-handler.js';

/** Matches any string. Typed, so the lint rule against `any` values is satisfied. */
const anyText: unknown = expect.any(String);

const REQUEST_ID = 'req_test';

/** A stand-in for Prisma's known request error, with the same name and code fields. */
class FakePrismaError extends Error {
  readonly code: string;
  constructor(code: string) {
    super('prisma internals: table admin_users, constraint xyz');
    this.name = 'PrismaClientKnownRequestError';
    this.code = code;
  }
}

describe('toErrorResponse', () => {
  it.each([
    [new ValidationError('VALIDATION_ERROR', 'Bad.'), 400, 'VALIDATION_ERROR'],
    [new UnauthenticatedError('UNAUTHENTICATED', 'Log in.'), 401, 'UNAUTHENTICATED'],
    [new UnauthenticatedError('TOTP_REQUIRED', 'Code needed.'), 401, 'TOTP_REQUIRED'],
    [new ForbiddenError('FORBIDDEN', 'No.'), 403, 'FORBIDDEN'],
    [new ForbiddenError('CSRF_FAILED', 'No.'), 403, 'CSRF_FAILED'],
    [new NotFoundError('NOT_FOUND', 'Missing.'), 404, 'NOT_FOUND'],
    [new ConflictError('SLUG_TAKEN', 'Taken.'), 409, 'SLUG_TAKEN'],
    [new PayloadTooLargeError('UPLOAD_TOO_LARGE', 'Too big.'), 413, 'UPLOAD_TOO_LARGE'],
    [new BusinessRuleError('BUSINESS_RULE_FAILED', 'Not yet.'), 422, 'BUSINESS_RULE_FAILED'],
    [new ServiceUnavailableError('MAINTENANCE_MODE', 'Later.'), 503, 'MAINTENANCE_MODE'],
  ])('maps %o to %i %s', (error, statusCode, code) => {
    const response = toErrorResponse(error, REQUEST_ID);

    expect(response.statusCode).toBe(statusCode);
    expect(response.body).toEqual({
      error: { code, message: error.message, requestId: REQUEST_ID },
    });
    expect(response.isUnexpected).toBe(false);
  });

  it('keeps the details of a typed error', () => {
    const error = new BusinessRuleError('BUSINESS_RULE_FAILED', 'Not ready.', {
      missing: ['thumbnail'],
    });

    expect(toErrorResponse(error, REQUEST_ID).body.error.details).toEqual({
      missing: ['thumbnail'],
    });
  });

  it('adds Retry-After to a rate-limit error', () => {
    const response = toErrorResponse(new RateLimitedError(42), REQUEST_ID);

    expect(response.statusCode).toBe(429);
    expect(response.headers).toEqual({ 'retry-after': '42' });
  });

  it('turns a Zod failure into VALIDATION_ERROR with path and message details', () => {
    const result = z.object({ title: z.string() }).safeParse({ title: 3 });
    if (result.success) {
      throw new Error('expected the parse to fail');
    }

    const response = toErrorResponse(result.error, REQUEST_ID);

    expect(response.statusCode).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual([{ path: 'title', message: anyText }]);
  });

  it('maps a Prisma unique violation to 409 without leaking its message', () => {
    const response = toErrorResponse(new FakePrismaError('P2002'), REQUEST_ID);

    expect(response.statusCode).toBe(409);
    expect(response.body.error.code).toBe('ALREADY_EXISTS');
    expect(JSON.stringify(response.body)).not.toContain('admin_users');
  });

  it('maps a Prisma "record not found" to 404', () => {
    const response = toErrorResponse(new FakePrismaError('P2025'), REQUEST_ID);

    expect(response.statusCode).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('hides the message of an unknown error behind a generic 500', () => {
    const response = toErrorResponse(new Error('connect ECONNREFUSED 10.0.0.5:5432'), REQUEST_ID);

    expect(response.statusCode).toBe(500);
    expect(response.isUnexpected).toBe(true);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('ECONNREFUSED');
  });

  it('treats a thrown non-error value as unexpected', () => {
    expect(toErrorResponse('just a string', REQUEST_ID).statusCode).toBe(500);
  });
});
