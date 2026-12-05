import { z } from 'zod';

/** An admin's name as others see it in the panel and the audit log. */
export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(100, 'Use at most 100 characters.');
