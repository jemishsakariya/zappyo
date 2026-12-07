import { act, renderHook } from '@testing-library/react';
import { ListGamesQuerySchema, ListMediaQuerySchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { useLocalTableState } from './use-local-table-state';

function local(initialQuery?: string) {
  return renderHook(() => useLocalTableState(ListMediaQuerySchema, initialQuery));
}

describe('useLocalTableState', () => {
  it('starts from the schema defaults, or from a query given to it', () => {
    expect(local().result.current.params).toEqual({ page: 1, pageSize: 24, sort: '-createdAt' });
    const { result } = local('status=READY&page=2');
    expect(result.current.params).toMatchObject({ page: 2, status: 'READY' });
    expect(result.current.filters).toEqual({ status: 'READY' });
    expect(result.current.isFiltered).toBe(true);
  });

  it('does not count a filter left at its default as set', () => {
    const plain = renderHook(() => useLocalTableState(ListGamesQuerySchema));
    expect(plain.result.current.params.deleted).toBe('exclude');
    expect(plain.result.current.filters).toEqual({});
    expect(plain.result.current.isFiltered).toBe(false);
    const bin = renderHook(() => useLocalTableState(ListGamesQuerySchema, 'deleted=only'));
    expect(bin.result.current.filters).toEqual({ deleted: 'only' });
    expect(bin.result.current.isFiltered).toBe(true);
  });

  it('keeps search, filters and page in the component, back on page 1 after a new search', () => {
    const { result } = local();
    act(() => {
      result.current.setPage(3);
    });
    expect(result.current.params.page).toBe(3);
    act(() => {
      result.current.setSearch('rocket');
    });
    expect(result.current.search).toBe('rocket');
    expect(result.current.params).toMatchObject({ q: 'rocket', page: 1 });
    act(() => {
      result.current.setFilter('kind', 'GIF');
    });
    expect(result.current.params.kind).toBe('GIF');
    act(() => {
      result.current.setFilter('kind', 'NOT-A-KIND');
    });
    expect(result.current.params.kind).toBeUndefined();
    act(() => {
      result.current.clearFilters();
    });
    expect(result.current.isFiltered).toBe(false);
  });

  it('does not touch the page URL', () => {
    const before = window.location.href;
    const { result } = local();
    act(() => {
      result.current.setSearch('boat');
    });
    expect(window.location.href).toBe(before);
  });
});
