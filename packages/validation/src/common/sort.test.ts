import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { parseSort, sortValues } from './sort.js';

describe('sort values', () => {
  const FIELDS = ['title', 'createdAt'] as const;
  const SortSchema = z.enum(sortValues(FIELDS)).default('-createdAt');

  it('allows each field in both directions and nothing else', () => {
    expect(sortValues(FIELDS)).toEqual(['title', 'createdAt', '-title', '-createdAt']);
    expect(SortSchema.parse(undefined)).toBe('-createdAt');
    expect(SortSchema.safeParse('id').success).toBe(false);
  });

  it('splits a value into field and direction', () => {
    expect(parseSort('-createdAt', FIELDS)).toEqual({ field: 'createdAt', direction: 'desc' });
    expect(parseSort('title', FIELDS)).toEqual({ field: 'title', direction: 'asc' });
  });
});
