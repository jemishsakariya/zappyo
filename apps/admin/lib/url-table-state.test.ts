import { z } from 'zod';
import { PaginationQuerySchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { checkedValue, filterKeysOf, parseTableQuery, tableQueryToSearch } from './url-table-state';

const Schema = PaginationQuerySchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(['name', '-name', 'updatedAt', '-updatedAt']).default('-updatedAt'),
  status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
});

function parse(query: string): z.output<typeof Schema> {
  return parseTableQuery(Schema, new URLSearchParams(query));
}

describe('parseTableQuery', () => {
  it('applies the defaults to an empty query string', () => {
    expect(parse('')).toEqual({ page: 1, pageSize: 24, sort: '-updatedAt' });
  });

  it('reads and converts every value', () => {
    expect(parse('page=3&pageSize=48&sort=name&q=racing&status=PUBLISHED')).toEqual({
      page: 3,
      pageSize: 48,
      sort: 'name',
      q: 'racing',
      status: 'PUBLISHED',
    });
  });

  it('falls back to the default for each invalid value, keeping the valid ones', () => {
    expect(parse('page=-3&pageSize=5000&sort=price&status=LOST&q=car')).toEqual({
      page: 1,
      pageSize: 24,
      sort: '-updatedAt',
      q: 'car',
    });
    expect(parse('page=abc&q=')).toEqual({ page: 1, pageSize: 24, sort: '-updatedAt' });
  });

  it('ignores keys the schema does not know', () => {
    expect(parse('evil=1&page=2')).toEqual({ page: 2, pageSize: 24, sort: '-updatedAt' });
  });
});

describe('tableQueryToSearch', () => {
  it('leaves defaults out of the URL to keep links short', () => {
    const search = tableQueryToSearch(Schema, { page: 1, pageSize: 24, sort: '-updatedAt' });
    expect(search.toString()).toBe('');
  });

  it('writes the values that differ from the defaults', () => {
    const search = tableQueryToSearch(Schema, {
      page: 2,
      pageSize: 48,
      sort: 'name',
      q: 'car racing',
      status: 'DRAFT',
    });
    expect(search.toString()).toBe('page=2&pageSize=48&q=car+racing&sort=name&status=DRAFT');
  });

  it('keeps keys outside the schema and replaces the ones inside', () => {
    const current = new URLSearchParams('view=compact&page=4&status=PUBLISHED');
    expect(tableQueryToSearch(Schema, { page: 1, status: undefined }, current).toString()).toBe(
      'view=compact',
    );
  });

  it('round-trips through parseTableQuery', () => {
    const values = { page: 5, pageSize: 96, sort: '-name', q: 'puzzle', status: 'PUBLISHED' };
    expect(parse(tableQueryToSearch(Schema, values).toString())).toEqual(values);
  });
});

describe('filters', () => {
  it('are every key except page, pageSize, sort and q', () => {
    expect(filterKeysOf(Schema)).toEqual(['status']);
  });

  it('accept only values their field allows', () => {
    expect(checkedValue(Schema, 'status', 'PUBLISHED')).toBe('PUBLISHED');
    expect(checkedValue(Schema, 'status', 'LOST')).toBeUndefined();
    expect(checkedValue(Schema, 'status', '')).toBeUndefined();
    expect(checkedValue(Schema, 'unknown', 'x')).toBeUndefined();
  });
});
