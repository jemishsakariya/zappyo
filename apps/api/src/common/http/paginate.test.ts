import { describe, expect, it } from 'vitest';

import { ValidationError } from '../errors/index.js';
import { paginate, type PageWindow } from './paginate.js';

const ALL_ITEMS = Array.from({ length: 25 }, (_, index) => index + 1);

/** A fake repository over 25 numbered rows. */
function loadFromList(items: number[]) {
  return ({ skip, take }: PageWindow) =>
    Promise.resolve({ items: items.slice(skip, skip + take), total: items.length });
}

describe('paginate', () => {
  it('returns the first page', async () => {
    const page = await paginate({ page: 1, pageSize: 10 }, loadFromList(ALL_ITEMS));

    expect(page.data).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(page.meta).toEqual({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
  });

  it('returns a middle page', async () => {
    const page = await paginate({ page: 2, pageSize: 10 }, loadFromList(ALL_ITEMS));

    expect(page.data[0]).toBe(11);
    expect(page.meta.page).toBe(2);
  });

  it('returns a shorter last page', async () => {
    const page = await paginate({ page: 3, pageSize: 10 }, loadFromList(ALL_ITEMS));

    expect(page.data).toEqual([21, 22, 23, 24, 25]);
  });

  it('returns an empty list with zero pages when there is nothing', async () => {
    const page = await paginate({ page: 1, pageSize: 10 }, loadFromList([]));

    expect(page).toEqual({ data: [], meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 } });
  });

  it('refuses a page size above the maximum', async () => {
    await expect(
      paginate({ page: 1, pageSize: 101 }, loadFromList(ALL_ITEMS)),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses page 0', async () => {
    await expect(
      paginate({ page: 0, pageSize: 10 }, loadFromList(ALL_ITEMS)),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
