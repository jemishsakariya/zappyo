import { z } from 'zod';

import { ERROR_CODES } from './error-codes.js';

/** One problem in a request that failed validation: where it is and what is wrong. */
export const ValidationIssueSchema = z.object({
  path: z.string(),
  message: z.string(),
});

/** The body of every error response (kyp/api-design.md section 4). */
export const ErrorBodySchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string(),
  }),
});

export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;
export type ErrorBody = z.infer<typeof ErrorBodySchema>;
