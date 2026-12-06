import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';

import type { TreeMove } from './sortable-order';
import { SortableTree, TREE_KEY_HELP, type SortableTreeProps } from './sortable-tree';

type Category = { id: string; parentId: string | null; name: string };

const CATEGORIES: Category[] = [
  { id: 'action', parentId: null, name: 'Action' },
  { id: 'shooter', parentId: 'action', name: 'Shooter' },
  { id: 'platform', parentId: 'action', name: 'Platform' },
  { id: 'puzzle', parentId: null, name: 'Puzzle' },
  { id: 'racing', parentId: null, name: 'Racing' },
  { id: 'cars', parentId: 'racing', name: 'Cars' },
];

afterEach(() => {
  toast.clear();
});

function Tree(props: Partial<SortableTreeProps<Category>>): JSX.Element {
  return (
    <SortableTree
      label="Categories"
      items={CATEGORIES}
      maxLevels={2}
      getLabel={(category) => category.name}
      onMove={() => Promise.resolve()}
      renderItem={(category, controls) => (
        <>
          <span>{category.name}</span>
          {(['moveUp', 'moveDown', 'moveInto', 'moveOut'] as const).map((name) => {
            const run = controls[name];
            return run === null ? null : (
              <button key={name} type="button" onClick={run}>
                {`${name} ${category.name}`}
              </button>
            );
          })}
        </>
      )}
      {...props}
    />
  );
}

/** Each row as its name, with a "-" for each level below the top. */
function rows(): string[] {
  const list = screen.getByRole('list', { name: 'Categories' });
  return within(list)
    .getAllByRole('listitem')
    .map((row) => {
      const name = within(row).getAllByText(/./u)[0]?.textContent ?? '';
      return `${'-'.repeat(Number(row.dataset['depth']))}${name}`;
    });
}

const announcement = (): string =>
  document.querySelector('[data-sortable-announcements]')?.textContent ?? '';

describe('SortableTree', () => {
  it('draws each parent before its children, indented, with grips that explain the keys', () => {
    render(<Tree />);
    expect(rows()).toEqual(['Action', '-Shooter', '-Platform', 'Puzzle', 'Racing', '-Cars']);
    const grip = screen.getByRole('button', { name: 'Move Cars' });
    expect(document.getElementById(grip.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      TREE_KEY_HELP,
    );
  });

  it('nests an item under the one above with the right arrow, and saves the move', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn((_move: TreeMove) => Promise.resolve());
    render(<Tree onMove={onMove} />);
    screen.getByRole('button', { name: 'Move Puzzle' }).focus();

    await user.keyboard(' ');
    expect(announcement()).toMatch(/^Picked up Puzzle, position 2 of 3 at the top level\./u);
    await user.keyboard('{ArrowRight}');
    expect(rows()).toEqual(['Action', '-Shooter', '-Platform', '-Puzzle', 'Racing', '-Cars']);
    expect(announcement()).toBe('Puzzle, position 3 of 3 in Action.');

    await user.keyboard('{ArrowRight}');
    expect(announcement()).toBe('Puzzle cannot move that way.');

    await user.keyboard(' ');
    expect(onMove).toHaveBeenCalledWith({
      id: 'puzzle',
      fromParentId: null,
      parentId: 'action',
      orderedIds: ['shooter', 'platform', 'puzzle'],
    });
    expect(announcement()).toBe('Puzzle, position 3 of 3 in Action. Dropped.');
    await vi.waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toEqual(['Order saved']);
    });
  });

  it('moves a child up and down, out with the left arrow, and cancels with Escape', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn((_move: TreeMove) => Promise.resolve());
    render(<Tree onMove={onMove} />);
    screen.getByRole('button', { name: 'Move Platform' }).focus();
    await user.keyboard(' {ArrowUp}');
    expect(rows()).toEqual(['Action', '-Platform', '-Shooter', 'Puzzle', 'Racing', '-Cars']);
    expect(announcement()).toBe('Platform, position 1 of 2 in Action.');
    await user.keyboard('{ArrowDown}{ArrowLeft}');
    expect(rows()).toEqual(['Action', '-Shooter', 'Platform', 'Puzzle', 'Racing', '-Cars']);
    expect(announcement()).toBe('Platform, position 2 of 4 at the top level.');
    await user.keyboard('{Escape}');
    expect(rows()).toEqual(['Action', '-Shooter', '-Platform', 'Puzzle', 'Racing', '-Cars']);
    expect(announcement()).toBe('Move cancelled. Platform, position 2 of 2 in Action.');
    expect(onMove).not.toHaveBeenCalled();
  });

  it('moves a parent with its children and never nests it', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn((_move: TreeMove) => Promise.resolve());
    render(<Tree onMove={onMove} />);
    screen.getByRole('button', { name: 'Move Racing' }).focus();
    await user.keyboard(' {ArrowRight}');
    expect(announcement()).toBe('Racing cannot move that way.');
    await user.keyboard('{ArrowUp}');
    // Not between Action and its children: straight above Action's family.
    expect(rows()).toEqual(['Action', '-Shooter', '-Platform', 'Racing', '-Cars', 'Puzzle']);
    await user.keyboard('{ArrowUp}');
    expect(rows()).toEqual(['Racing', '-Cars', 'Action', '-Shooter', '-Platform', 'Puzzle']);
    await user.keyboard(' ');
    expect(onMove).toHaveBeenCalledWith({
      id: 'racing',
      fromParentId: null,
      parentId: null,
      orderedIds: ['racing', 'action', 'puzzle'],
    });
  });

  it('offers the row menu moves where they are possible, and snaps back when saving fails', async () => {
    const user = userEvent.setup();
    let fail: (error: unknown) => void = () => undefined;
    const onMove = vi.fn(
      (_move: TreeMove) =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
    );
    render(<Tree onMove={onMove} />);
    expect(screen.queryByRole('button', { name: 'moveInto Racing' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'moveOut Puzzle' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'moveUp Shooter' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'moveOut Cars' }));
    expect(onMove).toHaveBeenCalledWith({
      id: 'cars',
      fromParentId: 'racing',
      parentId: null,
      orderedIds: ['action', 'puzzle', 'racing', 'cars'],
    });
    expect(rows()).toEqual(['Action', '-Shooter', '-Platform', 'Puzzle', 'Racing', 'Cars']);
    await act(async () => {
      fail(new Error('offline'));
      await Promise.resolve();
    });
    expect(rows()).toEqual(['Action', '-Shooter', '-Platform', 'Puzzle', 'Racing', '-Cars']);
    expect(announcement()).toBe('The change could not be saved. Cars, position 1 of 1 in Racing.');
    expect(currentToasts()).toEqual([
      expect.objectContaining({
        kind: 'error',
        message: 'The new order could not be saved. Please try again.',
      }),
    ]);
  });

  it('nests a third level when the tree allows three, but never deeper', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn((_move: TreeMove) => Promise.resolve());
    render(<Tree maxLevels={3} onMove={onMove} />);
    screen.getByRole('button', { name: 'Move Platform' }).focus();
    await user.keyboard(' {ArrowRight}');
    expect(rows()).toEqual(['Action', '-Shooter', '--Platform', 'Puzzle', 'Racing', '-Cars']);
    expect(announcement()).toBe('Platform, position 1 of 1 in Shooter.');
    await user.keyboard('{ArrowRight}');
    expect(announcement()).toBe('Platform cannot move that way.');
    await user.keyboard(' ');
    expect(onMove).toHaveBeenCalledWith({
      id: 'platform',
      fromParentId: 'action',
      parentId: 'shooter',
      orderedIds: ['platform'],
    });
    // Racing has Cars under it, so it may go one level down, under Puzzle, and no further.
    expect(screen.getByRole('button', { name: 'moveInto Racing' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'moveInto Shooter' })).toBeNull();
  });

  it('cannot be moved without permission', () => {
    render(<Tree disabled />);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Move Puzzle' }).disabled).toBe(
      true,
    );
    expect(screen.queryByRole('button', { name: /^move(Up|Down|Into|Out) /u })).toBeNull();
  });
});
