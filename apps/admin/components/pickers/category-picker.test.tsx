import { screen, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import type { AdminCategory, CatalogueRef } from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf } from '@/test/dom-text';
import { sampleCategory } from '@/test/category-samples';

import type * as Catalogue from './catalogue';
import {
  CategoryPicker,
  withCategory,
  withoutCategory,
  type CategoryChoice,
} from './category-picker';

const calls = vi.hoisted(() => ({
  readCategoryTree: vi.fn<(signal?: AbortSignal) => Promise<AdminCategory[]>>(),
}));
vi.mock('./catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof Catalogue>()),
  readCategoryTree: calls.readCategoryTree,
}));

const ID = {
  action: '01900000-0000-7000-8000-000000000001',
  shooter: '01900000-0000-7000-8000-000000000002',
  puzzle: '01900000-0000-7000-8000-000000000003',
  gone: '01900000-0000-7000-8000-000000000009',
};

/** Action (Shooter), Puzzle. */
function tree(): AdminCategory[] {
  return [
    sampleCategory({ id: ID.action, slug: 'action', name: 'Action' }),
    sampleCategory({ id: ID.shooter, slug: 'shooter', name: 'Shooter', parentId: ID.action }),
    sampleCategory({ id: ID.puzzle, slug: 'puzzle', name: 'Puzzle' }),
  ];
}

/** The element as an `<input>`, or a failed test. */
function asInput(element: HTMLElement): HTMLInputElement {
  if (!(element instanceof HTMLInputElement)) {
    throw new Error('Not an input.');
  }
  return element;
}

/** The element as a `<select>`, or a failed test. */
function asSelect(element: HTMLElement): HTMLSelectElement {
  if (!(element instanceof HTMLSelectElement)) {
    throw new Error('Not a select.');
  }
  return element;
}

const NONE: CategoryChoice = { ids: [], primaryId: null };

/** The picker holding its own value, as a form would. */
function Harness({
  initial = NONE,
  max = 10,
  readOnly,
  known,
  error,
  onChange,
}: {
  initial?: CategoryChoice;
  max?: number;
  readOnly?: boolean;
  known?: CatalogueRef[];
  error?: string;
  onChange?: (value: CategoryChoice) => void;
}): JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <CategoryPicker
      id="categories"
      label="Categories"
      hint="The first one is primary."
      error={error}
      value={value}
      max={max}
      readOnly={readOnly}
      known={known}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

function group(): HTMLElement {
  return screen.getByRole('group', { name: 'Categories' });
}

/** The chosen categories by path, and which one is primary. */
function chosen(): Array<{ path: string; primary: boolean }> {
  const primary = screen.queryByRole('group', { name: 'Primary category' });
  if (primary === null) {
    return [];
  }
  return within(primary)
    .getAllByRole('radio')
    .map((radio) => ({
      path: radio.closest('label')?.textContent ?? '',
      primary: asInput(radio).checked,
    }));
}

async function addSelect(): Promise<HTMLSelectElement> {
  return asSelect(await screen.findByLabelText('Add a category'));
}

/** Chooses a category in the select, then presses Add category. */
async function addCategory(user: ReturnType<typeof userEvent.setup>, id: string): Promise<void> {
  await user.selectOptions(await addSelect(), id);
  await user.click(screen.getByRole('button', { name: 'Add category' }));
}

beforeEach(() => {
  calls.readCategoryTree.mockReset().mockResolvedValue(tree());
});

describe('withCategory and withoutCategory', () => {
  it('make the first category added primary, and keep a primary while any is left', () => {
    const one = withCategory(NONE, 'a');
    expect(one).toEqual({ ids: ['a'], primaryId: 'a' });
    const two = withCategory(one, 'b');
    expect(two).toEqual({ ids: ['a', 'b'], primaryId: 'a' });
    expect(withCategory(two, 'a')).toBe(two);
    expect(withoutCategory(two, 'b')).toEqual({ ids: ['a'], primaryId: 'a' });
    expect(withoutCategory({ ids: ['a', 'b', 'c'], primaryId: 'a' }, 'a')).toEqual({
      ids: ['b', 'c'],
      primaryId: 'b',
    });
    expect(withoutCategory(one, 'a')).toEqual(NONE);
  });
});

describe('CategoryPicker', () => {
  it('adds categories by their path, the first one primary, and offers each only once', async () => {
    const onChange = vi.fn<(value: CategoryChoice) => void>();
    const user = renderInPanel(<Harness onChange={onChange} />);
    expect(within(group()).getByText('No category chosen yet.')).toBeDefined();
    expect(screen.getByText('Loading the categories')).toBeDefined();

    const select = await addSelect();
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Choose a category…', 'Action', 'Action / Shooter', 'Puzzle']);
    expect(calls.readCategoryTree).toHaveBeenCalledWith(expect.any(AbortSignal));
    await addCategory(user, ID.shooter);
    expect(onChange).toHaveBeenLastCalledWith({ ids: [ID.shooter], primaryId: ID.shooter });
    // Focus is back on the select, ready for the next one.
    expect(document.activeElement).toBe(await addSelect());
    await addCategory(user, ID.puzzle);
    expect(chosen()).toEqual([
      { path: 'Action / Shooter', primary: true },
      { path: 'Puzzle', primary: false },
    ]);
    expect(
      within(await addSelect())
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Choose a category…', 'Action']);
    expect((await addSelect()).value).toBe('');
  });

  it('only chooses on a change of the select: nothing is added until Add category', async () => {
    const onChange = vi.fn<(value: CategoryChoice) => void>();
    const user = renderInPanel(<Harness onChange={onChange} />);
    const select = await addSelect();
    const add = screen.getByRole('button', { name: 'Add category' });
    expect(attributeOf(add, 'disabled')).not.toBeNull();
    // A keyboard user passes Action on the way to Puzzle.
    await user.selectOptions(select, ID.action);
    await user.selectOptions(select, ID.puzzle);
    expect(onChange).not.toHaveBeenCalled();
    expect(attributeOf(add, 'disabled')).toBeNull();
    await user.click(add);
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ids: [ID.puzzle], primaryId: ID.puzzle });
  });

  it('keeps exactly one primary category as the admin switches and removes them', async () => {
    const onChange = vi.fn<(value: CategoryChoice) => void>();
    const user = renderInPanel(
      <Harness
        initial={{ ids: [ID.action, ID.shooter, ID.puzzle], primaryId: ID.action }}
        onChange={onChange}
      />,
    );
    await addSelect();
    await user.click(screen.getByRole('radio', { name: 'Puzzle' }));
    expect(onChange).toHaveBeenLastCalledWith({
      ids: [ID.action, ID.shooter, ID.puzzle],
      primaryId: ID.puzzle,
    });
    expect(chosen().filter((item) => item.primary)).toEqual([{ path: 'Puzzle', primary: true }]);

    // Removing the primary one makes the first one left primary.
    await user.click(screen.getByRole('button', { name: 'Remove Puzzle' }));
    expect(chosen()).toEqual([
      { path: 'Action', primary: true },
      { path: 'Action / Shooter', primary: false },
    ]);
    await user.click(screen.getByRole('button', { name: 'Remove Action / Shooter' }));
    await user.click(screen.getByRole('button', { name: 'Remove Action' }));
    expect(onChange).toHaveBeenLastCalledWith(NONE);
    expect(within(group()).getByText('No category chosen yet.')).toBeDefined();
  });

  it('adds no more once the most allowed are chosen, and says why', async () => {
    renderInPanel(
      <Harness max={2} initial={{ ids: [ID.action, ID.puzzle], primaryId: ID.action }} />,
    );
    const select = await addSelect();
    expect(select.disabled).toBe(true);
    expect(within(select).getAllByRole('option')[0]?.textContent).toBe('At most 2 categories');
  });

  it('says when every category is already chosen', async () => {
    renderInPanel(
      <Harness initial={{ ids: [ID.action, ID.shooter, ID.puzzle], primaryId: ID.action }} />,
    );
    const select = await addSelect();
    expect(select.disabled).toBe(true);
    expect(within(select).getAllByRole('option')[0]?.textContent).toBe('No other category');
  });

  it('names a chosen category from the item until the tree loads, and one that is gone', async () => {
    let answer: (categories: AdminCategory[]) => void = () => undefined;
    calls.readCategoryTree.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderInPanel(
      <Harness
        initial={{ ids: [ID.puzzle, ID.gone], primaryId: ID.puzzle }}
        known={[{ id: ID.puzzle, slug: 'puzzle', name: 'Puzzle game' }]}
      />,
    );
    expect(chosen()).toEqual([
      { path: 'Puzzle game', primary: true },
      { path: 'A category that no longer exists', primary: false },
    ]);
    answer(tree());
    await addSelect();
    expect(chosen()[0]?.path).toBe('Puzzle');
  });

  it('says when the categories could not load, and tries again', async () => {
    calls.readCategoryTree.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Boom', requestId: 'req-1' }),
    );
    const user = renderInPanel(<Harness />);
    const alert = (await screen.findByText(/The categories could not load\./)).closest(
      '[role="alert"]',
    );
    if (!(alert instanceof HTMLElement)) {
      throw new Error('The load error is not an alert.');
    }
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect((await addSelect()).disabled).toBe(false);
  });

  it('shows the choice read only: no adding, removing or switching', async () => {
    renderInPanel(
      <Harness readOnly initial={{ ids: [ID.action, ID.puzzle], primaryId: ID.puzzle }} />,
    );
    await vi.waitFor(() => {
      expect(chosen()[0]?.path).toBe('Action');
    });
    expect(screen.queryByLabelText('Add a category')).toBeNull();
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
    for (const radio of screen.getAllByRole('radio')) {
      expect(asInput(radio).disabled).toBe(true);
    }
    expect(asInput(screen.getByRole('radio', { name: 'Puzzle' })).checked).toBe(true);
  });

  it('is described by its hint', () => {
    renderInPanel(<Harness />);
    expect(group().getAttribute('aria-describedby')).toBe('categories-hint');
    expect(screen.getByText('The first one is primary.').id).toBe('categories-hint');
    expect(group().getAttribute('aria-invalid')).toBeNull();
  });

  it('shows an error in place of the hint and marks the group invalid', () => {
    renderInPanel(<Harness error="Choose the primary category." />);
    expect(group().getAttribute('aria-describedby')).toBe('categories-error');
    expect(screen.getByText('Choose the primary category.').id).toBe('categories-error');
    expect(screen.queryByText('The first one is primary.')).toBeNull();
    expect(group().getAttribute('aria-invalid')).toBe('true');
  });
});
