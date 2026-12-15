import { describe, expect, it } from 'vitest';

import { isBeyondLastPage, parseListQuery, parsePage, parseSort } from './list-query';

describe('parsePage', () => {
  it.each([
    [undefined, 1],
    ['1', 1],
    ['2', 2],
    ['37', 37],
    [['3', '4'], 3],
    ['0', 1],
    ['-2', 1],
    ['2.5', 1],
    ['abc', 1],
    ['1e3', 1],
    ['02', 1],
    [' 2', 1],
    ['10001', 1],
  ])('reads %j as page %d', (value, page) => {
    expect(parsePage(value)).toBe(page);
  });
});

describe('parseSort', () => {
  it('keeps a known sort and falls back to the default for anything else', () => {
    expect(parseSort('new')).toBe('new');
    expect(parseSort('rated')).toBe('rated');
    expect(parseSort(undefined)).toBe('popular');
    expect(parseSort('trending')).toBe('popular');
    expect(parseSort('NEW')).toBe('popular');
    expect(parseSort(undefined, 'new')).toBe('new');
    expect(parseSort('bogus', 'new')).toBe('new');
  });
});

describe('parseListQuery', () => {
  it('gives the defaults for an empty query and ignores unknown parameters', () => {
    expect(parseListQuery({})).toEqual({ page: 1, sort: 'popular' });
    expect(parseListQuery({ utm_source: 'mail', q: 'x' })).toEqual({ page: 1, sort: 'popular' });
    expect(parseListQuery({}, 'new')).toEqual({ page: 1, sort: 'new' });
  });

  it('reads both parameters', () => {
    expect(parseListQuery({ page: '3', sort: 'rated' })).toEqual({ page: 3, sort: 'rated' });
    expect(parseListQuery({ page: 'x', sort: 'x' })).toEqual({ page: 1, sort: 'popular' });
  });
});

describe('isBeyondLastPage', () => {
  it('is true only for a page after the last one', () => {
    expect(isBeyondLastPage(1, 0)).toBe(false);
    expect(isBeyondLastPage(1, 3)).toBe(false);
    expect(isBeyondLastPage(3, 3)).toBe(false);
    expect(isBeyondLastPage(4, 3)).toBe(true);
    expect(isBeyondLastPage(2, 0)).toBe(true);
  });
});
