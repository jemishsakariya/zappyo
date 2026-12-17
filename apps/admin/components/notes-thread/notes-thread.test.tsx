import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { attributeOf, textOf } from '@/test/dom-text';

import { cleanNote, noteProblem } from './note-rules';
import { NotesThread, type ThreadNote } from './notes-thread';

const MAX_LENGTH = 50;

const NOTES: ThreadNote[] = [
  {
    id: 'note-2',
    message: 'Asked the developer about the music licence.',
    authorName: 'Rita Reviewer',
    createdAt: '2026-12-15T10:30:00.000Z',
  },
  {
    id: 'note-1',
    message: 'Plays well on a phone.',
    authorName: null,
    createdAt: '2026-12-14T09:00:00.000Z',
  },
];

const saveNote = vi.fn<(message: string) => Promise<void>>();

/** The thread with its notes kept in state, as a screen would after the query refreshes. */
function Harness({ initial = NOTES }: { initial?: ThreadNote[] }): JSX.Element {
  const [notes, setNotes] = useState(initial);
  return (
    <NotesThread
      label="Internal notes"
      notes={notes}
      maxLength={MAX_LENGTH}
      onAdd={async (message) => {
        await saveNote(message);
        setNotes((current) => [
          ...current,
          {
            id: `note-${String(current.length + 1)}`,
            message,
            authorName: 'Sam Staff',
            createdAt: '2026-12-16T08:00:00.000Z',
          },
        ]);
      }}
    />
  );
}

function shownMessages(): string[] {
  const list = screen.getByRole('list', { name: 'Internal notes' });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => textOf(item.lastElementChild));
}

function noteBox(): HTMLElement {
  return screen.getByRole('textbox', { name: 'Add a note' });
}

beforeEach(() => {
  saveNote.mockReset().mockResolvedValue(undefined);
});

describe('the note rules', () => {
  it('trims the ends and refuses an empty or too long note', () => {
    expect(cleanNote('  \n Looks fine.\n ')).toBe('Looks fine.');
    expect(noteProblem(' \n\t ', MAX_LENGTH)).toBe('Write the note first.');
    expect(noteProblem('a'.repeat(MAX_LENGTH + 1), MAX_LENGTH)).toBe(
      'Keep the note within 50 characters.',
    );
    expect(noteProblem(`  ${'a'.repeat(MAX_LENGTH)}  `, MAX_LENGTH)).toBeNull();
  });
});

describe('NotesThread', () => {
  it('shows each note with its author and time, oldest first', () => {
    render(<Harness />);
    expect(shownMessages()).toEqual([
      'Plays well on a phone.',
      'Asked the developer about the music licence.',
    ]);
    const items = within(screen.getByRole('list', { name: 'Internal notes' })).getAllByRole(
      'listitem',
    );
    expect(textOf(items[0])).toContain('A removed admin');
    expect(textOf(items[1])).toContain('Rita Reviewer');
    expect(attributeOf(items[1]?.querySelector('time'), 'datetime')).toBe(
      '2026-12-15T10:30:00.000Z',
    );
    expect(textOf(items[1]?.querySelector('time'))).toContain('2026');
  });

  it('shows a note containing markup as text', () => {
    const markup = '<b>bold</b><script>alert(1)</script><img src=x onerror="alert(2)">';
    const { container } = render(
      <NotesThread
        label="Internal notes"
        maxLength={MAX_LENGTH}
        notes={[
          { id: 'n', message: markup, authorName: 'Eve', createdAt: NOTES[0]?.createdAt ?? '' },
        ]}
      />,
    );
    expect(shownMessages()).toEqual([markup]);
    expect(container.querySelector('b, script, img')).toBeNull();
  });

  it('adds with a secondary button, so the screen keeps its one primary action (P8-AD-08)', () => {
    render(<Harness />);
    const add = screen.getByRole('button', { name: 'Add note' });
    expect(add.className).toContain('bg-surf2');
    expect(add.className).not.toContain('bg-acc-fill');
  });

  it('refuses an empty note and keeps the focus in the box', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(noteBox(), '   ');
    await user.click(screen.getByRole('button', { name: 'Add note' }));

    expect(screen.getByText('Write the note first.')).toBeDefined();
    expect(attributeOf(noteBox(), 'aria-invalid')).toBe('true');
    expect(attributeOf(noteBox(), 'aria-describedby')).toContain(
      attributeOf(screen.getByText('Write the note first.'), 'id') ?? 'missing',
    );
    expect(document.activeElement).toBe(noteBox());
    expect(saveNote).not.toHaveBeenCalled();
  });

  it('refuses a note longer than the API takes', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(noteBox());
    await user.paste('a'.repeat(MAX_LENGTH + 1));
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    expect(screen.getByText('Keep the note within 50 characters.')).toBeDefined();
    expect(saveNote).not.toHaveBeenCalled();
  });

  it('shows the note as pending while it saves, then in the thread', async () => {
    let finishSave = (): void => undefined;
    saveNote.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishSave = resolve;
        }),
    );
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(noteBox(), '  Needs a second look at the ads.  ');
    await user.click(screen.getByRole('button', { name: 'Add note' }));

    expect(saveNote).toHaveBeenCalledWith('Needs a second look at the ads.');
    const pending = within(screen.getByRole('list', { name: 'Internal notes' }))
      .getAllByRole('listitem')
      .at(-1);
    expect(attributeOf(pending, 'aria-busy')).toBe('true');
    expect(textOf(pending)).toContain('Adding…');
    expect(textOf(pending)).toContain('Needs a second look at the ads.');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Add a note' }).value).toBe('');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Adding…' }).disabled).toBe(true);

    finishSave();
    await waitFor(() => {
      expect(textOf(screen.getByRole('status'))).toBe('Note added.');
    });
    expect(shownMessages()).toEqual([
      'Plays well on a phone.',
      'Asked the developer about the music licence.',
      'Needs a second look at the ads.',
    ]);
    expect(screen.queryByText('Adding…')).toBeNull();
  });

  it('shows a saved note once when the notes reload before the save has finished', async () => {
    let finishSave = (): void => undefined;
    function ReloadFirst(): JSX.Element {
      const [notes, setNotes] = useState(NOTES);
      return (
        <NotesThread
          label="Internal notes"
          notes={notes}
          maxLength={MAX_LENGTH}
          onAdd={async (message) => {
            setNotes((current) => [
              ...current,
              {
                id: 'note-3',
                message,
                authorName: 'Sam Staff',
                createdAt: '2026-12-16T08:00:00.000Z',
              },
            ]);
            await new Promise<void>((resolve) => {
              finishSave = resolve;
            });
          }}
        />
      );
    }
    const user = userEvent.setup();
    render(<ReloadFirst />);
    await user.type(noteBox(), 'Checked the credits.');
    await user.click(screen.getByRole('button', { name: 'Add note' }));

    await waitFor(() => {
      expect(shownMessages()).toEqual([
        'Plays well on a phone.',
        'Asked the developer about the music licence.',
        'Checked the credits.',
      ]);
    });
    expect(screen.queryByText('Adding…', { selector: 'li p' })).toBeNull();

    finishSave();
    await waitFor(() => {
      expect(textOf(screen.getByRole('status'))).toBe('Note added.');
    });
    expect(shownMessages()).toHaveLength(3);
  });

  it('gives the text back with the reason when the save fails', async () => {
    saveNote.mockRejectedValue(
      new ApiError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'You do not have permission to do this.',
        requestId: 'req-note-1',
      }),
    );
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(noteBox(), 'Copyright looks fine.');
    await user.click(screen.getByRole('button', { name: 'Add note' }));

    const alert = await screen.findByRole('alert');
    expect(textOf(alert)).toContain('You do not have permission to do this.');
    expect(textOf(alert)).toContain('req-note-1');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Add a note' }).value).toBe(
      'Copyright looks fine.',
    );
    expect(shownMessages()).toHaveLength(2);
    expect(document.activeElement).toBe(noteBox());
  });

  it('adds with Ctrl + Enter from the keyboard, while Enter alone starts a new line', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(noteBox());
    await user.keyboard('First line{Enter}second line');
    expect(saveNote).not.toHaveBeenCalled();
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => {
      expect(saveNote).toHaveBeenCalledWith('First line\nsecond line');
    });
  });

  it('shows the notes without the box when the admin may not add one, and says when there are none', () => {
    const { rerender } = render(
      <NotesThread label="Internal notes" maxLength={MAX_LENGTH} notes={NOTES} />,
    );
    expect(shownMessages()).toHaveLength(2);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add note' })).toBeNull();

    rerender(
      <NotesThread
        label="Internal notes"
        maxLength={MAX_LENGTH}
        notes={[]}
        emptyText="No notes on this report yet."
      />,
    );
    expect(screen.getByText('No notes on this report yet.')).toBeDefined();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
