import { describe, expect, it } from 'vitest';

import {
  SEARCH_QUERY_MAX_LENGTH,
  SearchQuerySchema,
  SearchSuggestionsQuerySchema,
} from './search.schemas.js';

describe('SearchQuerySchema', () => {
  it('treats a missing or blank query as no search', () => {
    expect(SearchQuerySchema.parse({})).toMatchObject({ q: '', page: 1 });
    expect(SearchQuerySchema.parse({ q: '   ' })).toMatchObject({ q: '' });
  });

  it('trims the query and keeps its special characters', () => {
    expect(SearchQuerySchema.parse({ q: '  "car" -race & (fast)!  ' }).q).toBe(
      '"car" -race & (fast)!',
    );
  });

  it('accepts the longest query and refuses one character more', () => {
    const longest = 'a'.repeat(SEARCH_QUERY_MAX_LENGTH);

    expect(SearchQuerySchema.safeParse({ q: longest }).success).toBe(true);
    expect(SearchQuerySchema.safeParse({ q: `${longest}a` }).success).toBe(false);
  });

  it('counts the length after trimming', () => {
    const padded = ` ${'a'.repeat(SEARCH_QUERY_MAX_LENGTH)} `;

    expect(SearchQuerySchema.safeParse({ q: padded }).success).toBe(true);
  });

  it('refuses control characters', () => {
    expect(SearchQuerySchema.safeParse({ q: 'car\u0000' }).success).toBe(false);
    expect(SearchQuerySchema.safeParse({ q: 'car\nrace' }).success).toBe(false);
  });
});

describe('SearchSuggestionsQuerySchema', () => {
  it('has no pagination', () => {
    expect(SearchSuggestionsQuerySchema.parse({ q: 'pu', page: '2' })).toEqual({ q: 'pu' });
  });
});
