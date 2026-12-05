import { z } from 'zod';

/**
 * The slug rule (kyp/api-design.md section 3). `@zappyo/utilities` creates slugs with the same pattern and
 * length; a test in apps/api checks that the two stay the same, because this package may not import that one.
 */
export const SLUG_MAX_LENGTH = 80;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const SlugSchema = z
  .string()
  .min(1, 'Must not be empty.')
  .max(SLUG_MAX_LENGTH, `Must be at most ${SLUG_MAX_LENGTH} characters.`)
  .regex(SLUG_PATTERN, 'Use lowercase letters and digits, with single hyphens between words.');

export const SlugParamsSchema = z.object({ slug: SlugSchema });
