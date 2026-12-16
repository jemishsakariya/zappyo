import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { z } from 'zod';

import { toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';

import { AppForm, useAppForm } from './app-form';
import { SaveCancelledError } from './form-helpers';
import { SwitchField } from './choice-fields';
import { SlugField, TextareaField } from './long-fields';
import { TextField } from './text-fields';

const GameSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title.').max(60, 'Keep the title to 60 characters.'),
  slug: z.string(),
  summary: z.string(),
  isFeatured: z.boolean(),
});

type GameValues = z.input<typeof GameSchema>;

const EMPTY: GameValues = { title: '', slug: '', summary: '', isFeatured: false };

const save = vi.fn<(values: GameValues) => Promise<GameValues | undefined>>();
const cancel = vi.fn<() => void>();
const reloadLatest = vi.fn<() => Promise<void>>();

function GameForm({
  defaults = EMPTY,
  readOnly,
}: {
  defaults?: GameValues;
  readOnly?: boolean;
}): JSX.Element {
  const form = useAppForm(GameSchema, defaults);
  return (
    <AppForm
      form={form}
      label="Game"
      onSave={save}
      savedMessage="Game saved"
      onCancel={cancel}
      onReloadLatest={reloadLatest}
      fieldLabels={{ title: 'Title', slug: 'Address', isFeatured: 'Featured' }}
      readOnly={readOnly}
    >
      <TextField<GameValues> name="title" label="Title" required />
      <SlugField<GameValues> name="slug" label="Address" sourceName="title" />
      <TextareaField<GameValues> name="summary" label="Summary" recommendedLength={10} />
      <SwitchField<GameValues> name="isFeatured" label="Featured" />
    </AppForm>
  );
}

function saveButton(): HTMLElement {
  return screen.getByRole('button', { name: 'Save' });
}

const STATUS_OF = { STALE_UPDATE: 409, VALIDATION_ERROR: 400, INTERNAL_ERROR: 500 } as const;

function apiError(code: keyof typeof STATUS_OF, details?: unknown): ApiError {
  return new ApiError({
    status: STATUS_OF[code],
    code,
    message: code === 'INTERNAL_ERROR' ? 'Something went wrong on our side.' : 'Not saved.',
    requestId: 'req-42',
    details,
  });
}

let success: MockInstance<typeof toast.success>;

beforeEach(() => {
  save.mockReset();
  cancel.mockReset();
  reloadLatest.mockReset();
  reloadLatest.mockResolvedValue(undefined);
  success = vi.spyOn(toast, 'success');
});

afterEach(() => {
  success.mockRestore();
  toast.clear();
  vi.restoreAllMocks();
});

describe('AppForm', () => {
  it('keeps Save off until something changes', async () => {
    const user = userEvent.setup();
    render(<GameForm />);
    expect(saveButton()).toHaveProperty('disabled', true);
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing');
    expect(saveButton()).toHaveProperty('disabled', false);
    expect(screen.getByText('Unsaved changes')).toBeDefined();
  });

  it('shows a field error once the field is left, tied to the input', async () => {
    const user = userEvent.setup();
    render(<GameForm />);
    const title = screen.getByLabelText('Title (required)');
    await user.type(title, 'x');
    await user.clear(title);
    expect(screen.queryByText('Enter a title.')).toBeNull();
    await user.tab();
    expect(await screen.findByText('Enter a title.')).toBeDefined();
    expect(title.getAttribute('aria-invalid')).toBe('true');
    expect(title.getAttribute('aria-describedby')).toContain(screen.getByText('Enter a title.').id);
    expect(save).not.toHaveBeenCalled();
  });

  it('saves the values, resets to what was saved and says so', async () => {
    const user = userEvent.setup();
    save.mockResolvedValue(undefined);
    render(<GameForm />);
    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing');
    await user.click(saveButton());
    await waitFor(() => {
      expect(success).toHaveBeenCalledWith('Game saved');
    });
    expect(save).toHaveBeenCalledWith({
      title: 'Car Racing',
      slug: 'car-racing',
      summary: '',
      isFeatured: false,
    });
    expect(saveButton()).toHaveProperty('disabled', true);
  });

  it('puts server field errors on their fields', async () => {
    const user = userEvent.setup();
    save.mockRejectedValue(
      apiError('VALIDATION_ERROR', [{ path: 'body.title', message: 'This title is taken.' }]),
    );
    render(<GameForm />);
    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing');
    await user.click(saveButton());
    expect(await screen.findByText('This title is taken.')).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows any other failure in a banner with the request id', async () => {
    const user = userEvent.setup();
    save.mockRejectedValue(apiError('INTERNAL_ERROR'));
    render(<GameForm />);
    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing');
    await user.click(saveButton());
    const banner = await screen.findByRole('alert');
    expect(within(banner).getByText('Something went wrong on our side.')).toBeDefined();
    expect(within(banner).getByText(/req-42/)).toBeDefined();
  });

  it('keeps the changes, with no banner and no toast, when the save was cancelled', async () => {
    const user = userEvent.setup();
    save.mockRejectedValue(new SaveCancelledError());
    render(<GameForm />);
    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing');
    await user.click(saveButton());
    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(success).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Title (required)')).toHaveProperty('value', 'Car Racing');
    await waitFor(() => {
      expect(saveButton()).toHaveProperty('disabled', false);
    });
  });

  it('opens the stale-update dialog on 409 STALE_UPDATE and reloads the latest version', async () => {
    const user = userEvent.setup();
    save.mockRejectedValue(apiError('STALE_UPDATE'));
    render(<GameForm />);
    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing');
    await user.click(saveButton());
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    expect(within(dialog).getByText(/Title/)).toBeDefined();
    expect(within(dialog).getByText(/Car Racing/)).toBeDefined();

    // It cannot be closed by Escape: the admin has to choose.
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeDefined();

    await user.click(within(dialog).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(reloadLatest).toHaveBeenCalledOnce();
  });

  it('copies the changes from the stale-update dialog', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    save.mockRejectedValue(apiError('STALE_UPDATE'));
    render(<GameForm />);
    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing');
    await user.click(saveButton());
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Copy my changes and reload' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('Title: Car Racing\nAddress: car-racing');
    });
  });

  it('saves on Ctrl/Cmd + S only when there are changes', async () => {
    const user = userEvent.setup();
    save.mockResolvedValue(undefined);
    render(<GameForm />);
    const clean = fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    expect(clean).toBe(false); // the browser's "Save page" never opens
    expect(save).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing');
    act(() => {
      fireEvent.keyDown(window, { key: 's', metaKey: true });
    });
    await waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
  });

  it('asks before Cancel throws away changes', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<GameForm />);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledOnce();

    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledOnce();
  });
});

describe('the fields', () => {
  it('makes the address from the title until the admin types in it', async () => {
    const user = userEvent.setup();
    render(<GameForm />);
    const address = screen.getByLabelText('Address');
    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing 3D');
    expect(address).toHaveProperty('value', 'car-racing-3d');

    await user.clear(address);
    await user.type(address, 'racer');
    await user.type(screen.getByLabelText('Title (required)'), '!');
    expect(address).toHaveProperty('value', 'racer');

    await user.click(screen.getByRole('button', { name: 'Make from the title' }));
    expect(address).toHaveProperty('value', 'car-racing-3d');
  });

  it('keeps a saved address that differs from the title', () => {
    render(<GameForm defaults={{ ...EMPTY, title: 'Car Racing', slug: 'racer' }} />);
    expect(screen.getByLabelText('Address')).toHaveProperty('value', 'racer');
    expect(screen.getByRole('button', { name: 'Make from the title' })).toBeDefined();
    expect(saveButton()).toHaveProperty('disabled', true);
  });

  it('turns the switch on and off', async () => {
    const user = userEvent.setup();
    render(<GameForm />);
    const featured = screen.getByRole('switch', { name: 'Featured' });
    expect(featured.getAttribute('aria-checked')).toBe('false');
    await user.click(featured);
    expect(featured.getAttribute('aria-checked')).toBe('true');
    expect(saveButton()).toHaveProperty('disabled', false);
  });

  it('counts the characters of a text with a recommended length', async () => {
    const user = userEvent.setup();
    render(<GameForm />);
    await user.type(screen.getByLabelText('Summary'), 'Fast cars!!');
    expect(screen.getByText('11 of 10 characters (longer than advised)').className).toContain(
      'text-warning',
    );
  });

  it('offers no Save, Cancel or Ctrl/Cmd + S when read only', async () => {
    const user = userEvent.setup();
    render(<GameForm readOnly />);
    expect(screen.getByRole('form', { name: 'Game' })).toBeDefined();
    // The fields of this test form are left editable, to show the form itself will not save.
    await user.type(screen.getByLabelText('Title (required)'), 'Car Racing');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    const pressed = fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    expect(pressed).toBe(false);
    await act(async () => {
      await Promise.resolve();
    });
    expect(save).not.toHaveBeenCalled();
  });
});
