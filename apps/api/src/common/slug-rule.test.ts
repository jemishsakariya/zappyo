/**
 * `@zappyo/utilities` creates slugs and `@zappyo/validation` checks them. The validation package may not
 * import utilities (folder-structure rule 4), so this test keeps their two copies of the rule identical.
 */
import * as utilities from '@zappyo/utilities';
import * as validation from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

describe('the slug rule', () => {
  it('has the same pattern and maximum length in utilities and validation', () => {
    expect(validation.SLUG_PATTERN.source).toBe(utilities.SLUG_PATTERN.source);
    expect(validation.SLUG_MAX_LENGTH).toBe(utilities.SLUG_MAX_LENGTH);
  });

  it.each(["Super Mario's Café!", 'Tom & Jerry', 'x'.repeat(200)])(
    'accepts every slug createSlug makes, for example from %j',
    (title) => {
      expect(validation.SlugSchema.safeParse(utilities.createSlug(title)).success).toBe(true);
    },
  );
});
