import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';

import { LIST_KEY_HELP, SortableList, type SortableListProps } from './sortable-list';

type Shot = { id: string; name: string };

const SHOTS: Shot[] = [
  { id: 'a', name: 'Title screen' },
  { id: 'b', name: 'Level one' },
  { id: 'c', name: 'Boss fight' },
];

const FAILED = new ApiError({
  status: 503,
  code: 'SERVICE_UNAVAILABLE',
  message: 'The service is busy. Please try again.',
  requestId: 'req-9',
});

afterEach(() => {
  toast.clear();
});

function List(props: Partial<SortableListProps<Shot>>): JSX.Element {
  return (
    <SortableList
      label="Screenshots"
      items={SHOTS}
      getId={(shot) => shot.id}
      getLabel={(shot) => shot.name}
      onReorder={() => Promise.resolve()}
      renderItem={(shot, controls) => (
        <>
          <span>{shot.name}</span>
          {controls.moveUp === null ? null : (
            <button type="button" onClick={controls.moveUp}>
              Move {shot.name} up
            </button>
          )}
          {controls.moveDown === null ? null : (
            <button type="button" onClick={controls.moveDown}>
              Move {shot.name} down
            </button>
          )}
        </>
      )}
      {...props}
    />
  );
}

function names(): string[] {
  const list = screen.getByRole('list', { name: 'Screenshots' });
  return within(list)
    .getAllByRole('listitem')
    .map((row) => within(row).getAllByText(/./u)[0]?.textContent ?? '');
}

const announcement = (): string =>
  document.querySelector('[data-sortable-announcements]')?.textContent ?? '';

describe('SortableList', () => {
  it('draws a named list with a grip per row that explains the keys', () => {
    render(<List />);
    expect(names()).toEqual(['Title screen', 'Level one', 'Boss fight']);
    const grip = screen.getByRole('button', { name: 'Move Boss fight' });
    expect(grip.getAttribute('aria-pressed')).toBe('false');
    const help = document.getElementById(grip.getAttribute('aria-describedby') ?? '');
    expect(help?.textContent).toBe(LIST_KEY_HELP);
  });

  it('picks up, moves and drops with the keyboard, announcing each step, then saves', async () => {
    const user = userEvent.setup();
    const onReorder = vi.fn(() => Promise.resolve());
    render(<List onReorder={onReorder} />);
    const grip = screen.getByRole('button', { name: 'Move Boss fight' });
    grip.focus();

    await user.keyboard(' ');
    expect(grip.getAttribute('aria-pressed')).toBe('true');
    expect(announcement()).toMatch(/^Picked up Boss fight, position 3 of 3\./u);

    await user.keyboard('{ArrowUp}');
    expect(names()).toEqual(['Title screen', 'Boss fight', 'Level one']);
    expect(announcement()).toBe('Boss fight, position 2 of 3.');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move Boss fight' }));

    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(announcement()).toBe('Boss fight is already first.');
    expect(onReorder).not.toHaveBeenCalled();

    await user.keyboard(' ');
    expect(onReorder).toHaveBeenCalledWith(['c', 'a', 'b']);
    expect(announcement()).toBe('Boss fight dropped at position 1 of 3.');
    expect(names()).toEqual(['Boss fight', 'Title screen', 'Level one']);
    await vi.waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toEqual(['Order saved']);
    });
  });

  it('cancels with Escape and when focus leaves, saving nothing', async () => {
    const user = userEvent.setup();
    const onReorder = vi.fn(() => Promise.resolve());
    render(<List onReorder={onReorder} />);
    screen.getByRole('button', { name: 'Move Title screen' }).focus();
    await user.keyboard(' {ArrowDown}');
    expect(names()).toEqual(['Level one', 'Title screen', 'Boss fight']);
    // The row moved down in the page; its grip keeps the focus.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move Title screen' }));
    await user.keyboard('{Escape}');
    expect(names()).toEqual(['Title screen', 'Level one', 'Boss fight']);
    expect(announcement()).toBe('Move cancelled. Title screen is back at position 1 of 3.');

    await user.keyboard(' {ArrowDown}');
    await user.tab();
    expect(names()).toEqual(['Title screen', 'Level one', 'Boss fight']);
    expect(onReorder).not.toHaveBeenCalled();
  });

  it('saves nothing when a row is dropped where it was', async () => {
    const user = userEvent.setup();
    const onReorder = vi.fn(() => Promise.resolve());
    render(<List onReorder={onReorder} />);
    screen.getByRole('button', { name: 'Move Level one' }).focus();
    await user.keyboard(' {ArrowDown}{ArrowUp} ');
    expect(announcement()).toBe('Level one dropped. The order did not change.');
    expect(onReorder).not.toHaveBeenCalled();
    expect(currentToasts()).toEqual([]);
  });

  it('snaps back and shows the error when the save fails', async () => {
    const user = userEvent.setup();
    let fail: (error: unknown) => void = () => undefined;
    const onReorder = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
    );
    render(<List onReorder={onReorder} />);
    await user.click(screen.getByRole('button', { name: 'Move Title screen down' }));
    expect(onReorder).toHaveBeenCalledWith(['b', 'a', 'c']);
    expect(names()).toEqual(['Level one', 'Title screen', 'Boss fight']);
    // One save at a time: the grips wait for it, keeping the focus where it is.
    expect(
      screen.getByRole('button', { name: 'Move Boss fight' }).getAttribute('aria-disabled'),
    ).toBe('true');
    screen.getByRole('button', { name: 'Move Boss fight' }).focus();
    await user.keyboard(' ');
    expect(
      screen.getByRole('button', { name: 'Move Boss fight' }).getAttribute('aria-pressed'),
    ).toBe('false');

    await act(async () => {
      fail(FAILED);
      await Promise.resolve();
    });
    expect(names()).toEqual(['Title screen', 'Level one', 'Boss fight']);
    expect(currentToasts()).toEqual([
      expect.objectContaining({ kind: 'error', message: FAILED.message, requestId: 'req-9' }),
    ]);
    expect(announcement()).toBe(
      'The order could not be saved. Title screen is back at position 1 of 3.',
    );
    expect(
      screen.getByRole('button', { name: 'Move Boss fight' }).hasAttribute('aria-disabled'),
    ).toBe(false);
  });

  it('offers Move up and Move down only where the row can go', () => {
    render(<List />);
    expect(screen.queryByRole('button', { name: 'Move Title screen up' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move Boss fight down' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Move Level one up' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Move Level one down' })).toBeDefined();
  });

  it('shows the order the parent loads after a save, even if it differs', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<List />);
    await user.click(screen.getByRole('button', { name: 'Move Title screen down' }));
    await vi.waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toEqual(['Order saved']);
    });
    expect(names()).toEqual(['Level one', 'Title screen', 'Boss fight']);
    // Another admin moved Boss fight first in the meantime.
    rerender(
      <List items={[SHOTS[2], SHOTS[1], SHOTS[0]].flatMap((shot) => (shot ? [shot] : []))} />,
    );
    expect(names()).toEqual(['Boss fight', 'Level one', 'Title screen']);
  });

  it('shows the new order from the parent once it is loaded again', () => {
    const { rerender } = render(<List />);
    rerender(
      <List items={[SHOTS[2], SHOTS[0], SHOTS[1]].flatMap((shot) => (shot ? [shot] : []))} />,
    );
    expect(names()).toEqual(['Boss fight', 'Title screen', 'Level one']);
  });

  it('cannot be moved without permission', async () => {
    const user = userEvent.setup();
    render(<List disabled />);
    const grip = screen.getByRole<HTMLButtonElement>('button', { name: 'Move Level one' });
    expect(grip.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Move Level one up' })).toBeNull();
    grip.focus();
    await user.keyboard(' ');
    expect(grip.getAttribute('aria-pressed')).toBe('false');
  });
});
