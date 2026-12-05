import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { dataOf, listOf } from './envelopes.js';
import { ErrorBodySchema } from './error-body.js';
import { IdSchema } from './ids.js';
import { PAGE_SIZE_DEFAULT, PAGE_SIZE_MAX, PaginationQuerySchema } from './pagination.js';
import { SLUG_MAX_LENGTH, SlugSchema } from './slug.js';

describe('SlugSchema', () => {
  it.each(['car-racing', 'game2', '2048', 'a'])('accepts %j', (slug) => {
    expect(SlugSchema.safeParse(slug).success).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['uppercase', 'Car-Racing'],
    ['double hyphen', 'car--racing'],
    ['leading hyphen', '-car'],
    ['trailing hyphen', 'car-'],
    ['space', 'car racing'],
    ['accent', 'café'],
    ['underscore', 'car_racing'],
    ['too long', 'a'.repeat(SLUG_MAX_LENGTH + 1)],
  ])('refuses %s', (_label, slug) => {
    expect(SlugSchema.safeParse(slug).success).toBe(false);
  });

  it('accepts a slug of exactly the maximum length', () => {
    expect(SlugSchema.safeParse('a'.repeat(SLUG_MAX_LENGTH)).success).toBe(true);
  });
});

describe('IdSchema', () => {
  it('accepts a UUID version 7', () => {
    expect(IdSchema.safeParse('018f3c1e-7d2a-7b3c-9d4e-5f6a7b8c9d0e').success).toBe(true);
  });

  it.each([
    ['a UUID version 4', '3b241101-e2bb-4255-8caf-4136c566a962'],
    ['a number', '42'],
    ['text', 'not-an-id'],
  ])('refuses %s', (_label, id) => {
    expect(IdSchema.safeParse(id).success).toBe(false);
  });
});

describe('PaginationQuerySchema', () => {
  it('uses page 1 and the default page size when nothing is given', () => {
    expect(PaginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: PAGE_SIZE_DEFAULT });
  });

  it('turns query-string text into numbers', () => {
    expect(PaginationQuerySchema.parse({ page: '3', pageSize: '50' })).toEqual({
      page: 3,
      pageSize: 50,
    });
  });

  it('accepts the maximum page size', () => {
    expect(PaginationQuerySchema.safeParse({ pageSize: String(PAGE_SIZE_MAX) }).success).toBe(true);
  });

  it.each([
    ['a page size above the maximum', { pageSize: String(PAGE_SIZE_MAX + 1) }],
    ['page 0', { page: '0' }],
    ['a negative page', { page: '-1' }],
    ['a fractional page', { page: '1.5' }],
    ['text', { page: 'two' }],
  ])('refuses %s', (_label, query) => {
    expect(PaginationQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('response envelopes', () => {
  it('dataOf wraps one item', () => {
    const schema = dataOf(z.object({ name: z.string() }));

    expect(schema.parse({ data: { name: 'x' } })).toEqual({ data: { name: 'x' } });
  });

  it('listOf requires items and pagination meta', () => {
    const schema = listOf(z.object({ name: z.string() }));

    expect(schema.safeParse({ data: [{ name: 'x' }] }).success).toBe(false);
    expect(
      schema.safeParse({ data: [], meta: { page: 1, pageSize: 24, total: 0, totalPages: 0 } })
        .success,
    ).toBe(true);
  });
});

describe('ErrorBodySchema', () => {
  it('refuses an error code that is not in the list', () => {
    const body = { error: { code: 'SOMETHING_NEW', message: 'x', requestId: 'req_1' } };

    expect(ErrorBodySchema.safeParse(body).success).toBe(false);
  });
});
