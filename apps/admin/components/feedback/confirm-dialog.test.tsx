import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState, type JSX } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Button } from '@zappyo/ui';

import { ApiError } from '@/services/api-error';

import { ConfirmDialog } from './confirm-dialog';

type ExampleProps = {
  onConfirm: () => Promise<void> | void;
  typedConfirmation?: string;
};

function Example({ onConfirm, typedConfirmation }: ExampleProps): JSX.Element {
  return (
    <ConfirmDialog
      trigger={<Button>Hide game</Button>}
      title="Hide 'Car Racing'?"
      description="It will disappear from the website right away."
      confirmLabel="Hide game"
      tone="danger"
      onConfirm={onConfirm}
      {...(typedConfirmation === undefined ? {} : { typedConfirmation })}
    />
  );
}

async function openDialog(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Hide game' }));
  return user;
}

describe('ConfirmDialog', () => {
  it('asks the question, says what happens and names the action', async () => {
    render(<Example onConfirm={vi.fn()} />);
    await openDialog();
    const dialog = screen.getByRole('alertdialog', { name: "Hide 'Car Racing'?" });
    expect(dialog.textContent).toContain('It will disappear from the website right away.');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDefined();
    const confirm = screen.getAllByRole('button', { name: 'Hide game' }).at(-1);
    expect(confirm?.classList.contains('bg-danger')).toBe(true);
  });

  it('runs the action only after confirm, then closes and returns focus to the opener', async () => {
    const onConfirm = vi.fn();
    render(<Example onConfirm={onConfirm} />);
    const user = await openDialog();
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getAllByRole('button', { name: 'Hide game' }).at(-1) ?? document.body);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Hide game' }));
  });

  it('does nothing on Cancel or Esc, and focus goes back to the opener', async () => {
    const onConfirm = vi.fn();
    render(<Example onConfirm={onConfirm} />);
    const user = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Hide game' }));

    await user.click(screen.getByRole('button', { name: 'Hide game' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('enforces typed confirmation: the action works only with the exact text', async () => {
    const onConfirm = vi.fn();
    render(<Example onConfirm={onConfirm} typedConfirmation="Car Racing" />);
    const user = await openDialog();
    const confirm = screen.getAllByRole('button', { name: 'Hide game' }).at(-1);
    const field = screen.getByLabelText('Type "Car Racing" to confirm');
    expect(confirm).toHaveProperty('disabled', true);

    await user.type(field, 'car racing{Enter}');
    expect(confirm).toHaveProperty('disabled', true);
    expect(onConfirm).not.toHaveBeenCalled();

    await user.clear(field);
    await user.type(field, 'Car Racing');
    expect(confirm).toHaveProperty('disabled', false);
    await user.keyboard('{Enter}');
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('starts empty again after it was closed', async () => {
    render(<Example onConfirm={vi.fn()} typedConfirmation="Car Racing" />);
    const user = await openDialog();
    await user.type(screen.getByLabelText('Type "Car Racing" to confirm'), 'Car Racing');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Hide game' }));
    expect(screen.getByLabelText<HTMLInputElement>('Type "Car Racing" to confirm').value).toBe('');
  });

  it('stays open and busy while the action runs, and runs it once', async () => {
    let finish: () => void = () => undefined;
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    render(<Example onConfirm={onConfirm} />);
    const user = await openDialog();
    await user.click(screen.getAllByRole('button', { name: 'Hide game' }).at(-1) ?? document.body);
    const busy = screen.getByRole('button', { name: 'Working…' });
    expect(busy).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', true);
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeDefined();
    expect(onConfirm).toHaveBeenCalledTimes(1);

    finish();
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
  });

  it('shows the API reason when the action fails and lets the admin try again', async () => {
    const onConfirm = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Move its 12 games to another category first.',
          requestId: 'r-1',
        }),
      )
      .mockResolvedValueOnce(undefined);
    render(<Example onConfirm={onConfirm} />);
    const user = await openDialog();
    const confirm = (): HTMLElement =>
      screen.getAllByRole('button', { name: 'Hide game' }).at(-1) ?? document.body;
    await user.click(confirm());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Move its 12 games to another category first.',
    );
    expect(screen.getByRole('alertdialog')).toBeDefined();

    await user.click(confirm());
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
  });

  it('can be opened from elsewhere and returns focus where it is told', async () => {
    function FromMenu(): JSX.Element {
      const [open, setOpen] = useState(false);
      const menuButton = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button ref={menuButton} type="button" onClick={() => setOpen(true)}>
            More
          </button>
          <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            returnFocusTo={menuButton}
            title="Disable Ada?"
            description="Ada is signed out everywhere and cannot sign in."
            confirmLabel="Disable admin"
            onConfirm={vi.fn()}
          />
        </>
      );
    }
    render(<FromMenu />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: 'Disable admin' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'More' }));
  });

  it('shows the fields the action needs, and confirms only once they allow it', async () => {
    const onConfirm = vi.fn();
    function WithTarget(): JSX.Element {
      const [target, setTarget] = useState('');
      return (
        <ConfirmDialog
          trigger={<Button>Delete</Button>}
          title="Delete 'Action'?"
          description="Its games move to the category you choose."
          confirmLabel="Delete category"
          tone="danger"
          confirmDisabled={target === ''}
          onConfirm={onConfirm}
        >
          <label>
            Move its games to
            <select
              value={target}
              onChange={(event) => {
                setTarget(event.target.value);
              }}
            >
              <option value="">Choose a category</option>
              <option value="puzzle">Puzzle</option>
            </select>
          </label>
        </ConfirmDialog>
      );
    }
    render(<WithTarget />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const confirmButton = screen.getByRole('button', { name: 'Delete category' });
    expect(confirmButton).toHaveProperty('disabled', true);
    // Submitting the form (Enter) does not get past it either.
    const form = confirmButton.closest('form');
    expect(form).not.toBeNull();
    if (form !== null) {
      fireEvent.submit(form);
    }
    expect(onConfirm).not.toHaveBeenCalled();
    await user.selectOptions(screen.getByLabelText('Move its games to'), 'Puzzle');
    expect(confirmButton).toHaveProperty('disabled', false);
    await user.click(confirmButton);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('gives focus to the fallback when the element to return to is gone', async () => {
    function GoneOpener(): JSX.Element {
      const [open, setOpen] = useState(false);
      const [shown, setShown] = useState(true);
      // Kept once drawn, as a screen keeps the menu button that opened a dialog.
      const [row, setRow] = useState<HTMLButtonElement | null>(null);
      const heading = useRef<HTMLHeadingElement>(null);
      return (
        <>
          <h1 ref={heading} tabIndex={-1}>
            Categories
          </h1>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          {shown ? (
            <button
              ref={(element) => {
                if (element !== null) {
                  setRow(element);
                }
              }}
              type="button"
            >
              Row menu
            </button>
          ) : null}
          <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            // A plain object, as a screen passes it: it keeps the element after its row is gone.
            returnFocusTo={{ current: row }}
            fallbackFocusTo={heading}
            title="Delete 'Puzzle'?"
            description="It is removed."
            confirmLabel="Delete category"
            onConfirm={() => {
              setShown(false);
            }}
          />
        </>
      );
    }
    render(<GoneOpener />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('button', { name: 'Delete category' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(screen.queryByRole('button', { name: 'Row menu' })).toBeNull();
    // Not lost on the page: on the heading.
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Categories' }));
  });
});
