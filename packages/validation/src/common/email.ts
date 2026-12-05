import { z } from 'zod';

/**
 * An email address as typed by a person: trimmed and lowercased before it is checked, because emails are
 * stored lowercase (decision BE-0008).
 */
export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Must be at most 254 characters.')
  .pipe(z.email({ message: 'Must be a valid email address.' }));
