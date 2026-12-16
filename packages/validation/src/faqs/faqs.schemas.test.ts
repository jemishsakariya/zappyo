import { describe, expect, it } from 'vitest';

import {
  CreateFaqGroupBodySchema,
  PublicFaqsQuerySchema,
  ReorderFaqsBodySchema,
} from './faqs.schemas.js';

const GAME_ID = '01937f6a-1b2c-7d3e-8f40-123456789abc';
const CATEGORY_ID = '01937f6a-1b2c-7d3e-8f40-123456789abd';

describe('CreateFaqGroupBodySchema', () => {
  it.each([
    { scope: 'GLOBAL' },
    { scope: 'DEVELOPER' },
    { scope: 'GAME', gameId: GAME_ID },
    { scope: 'CATEGORY', categoryId: CATEGORY_ID },
  ])('accepts a $scope group with the owner it needs', (owner) => {
    expect(CreateFaqGroupBodySchema.safeParse({ ...owner, title: 'Questions' }).success).toBe(true);
  });

  it.each([
    { scope: 'GLOBAL', gameId: GAME_ID },
    { scope: 'DEVELOPER', categoryId: CATEGORY_ID },
    { scope: 'GAME' },
    { scope: 'GAME', gameId: GAME_ID, categoryId: CATEGORY_ID },
    { scope: 'CATEGORY', gameId: GAME_ID },
  ])('refuses a $scope group with the wrong owner', (owner) => {
    expect(CreateFaqGroupBodySchema.safeParse({ ...owner, title: 'Questions' }).success).toBe(
      false,
    );
  });

  it('shows a new group unless told otherwise', () => {
    expect(CreateFaqGroupBodySchema.parse({ scope: 'GLOBAL', title: ' Help ' })).toEqual({
      scope: 'GLOBAL',
      title: 'Help',
      isVisible: true,
    });
  });
});

describe('ReorderFaqsBodySchema', () => {
  it('refuses a question listed twice', () => {
    expect(ReorderFaqsBodySchema.safeParse({ faqIds: [GAME_ID, GAME_ID] }).success).toBe(false);
  });
});

describe('PublicFaqsQuerySchema', () => {
  it('answers only the scopes without an owner', () => {
    expect(PublicFaqsQuerySchema.safeParse({ scope: 'GLOBAL' }).success).toBe(true);
    expect(PublicFaqsQuerySchema.safeParse({ scope: 'GAME' }).success).toBe(false);
  });
});
