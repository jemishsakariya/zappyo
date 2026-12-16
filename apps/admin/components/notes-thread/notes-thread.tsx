'use client';

import { formatDate } from '@zappyo/utilities';
import { LoaderCircle } from 'lucide-react';
import { useId, useRef, useState, type JSX, type KeyboardEvent } from 'react';

import { Button, Field, Textarea } from '@zappyo/ui';

import { FormErrorBanner } from '@/components/form/form-error-banner';

import { cleanNote, noteProblem } from './note-rules';

/*
 * Internal notes (P6-AD-01; kyp/adminpanel/screens.md, submissions and inbox): the notes staff leave on a
 * submission, a contact message or a game report, oldest first like a conversation, and a box to add one
 * below them. A note is plain text: it is shown exactly as typed, markup included, never as HTML.
 *
 * The thread knows nothing about where notes are stored. A submission gives its `NOTE` reviews, a contact
 * message or a game report the `NOTE` kind of its events table (decision 0028 section 2); the screen maps
 * them to `ThreadNote` and saves through `onAdd`.
 */

/** One internal note, whatever it is attached to. */
export type ThreadNote = {
  id: string;
  /** The note as written. Always shown as plain text. */
  message: string;
  /** The admin who wrote it; `null` when that account no longer exists. */
  authorName: string | null;
  /** When it was written: the ISO time the API sends. */
  createdAt: string;
};

type NotesThreadProps = {
  /** Names the list for screen readers: "Internal notes". */
  label: string;
  /** Every note, in any order: the thread shows them oldest first. */
  notes: readonly ThreadNote[];
  /** The longest note the API takes, in characters. */
  maxLength: number;
  /**
   * Saves a new note (already trimmed). Resolve once the notes passed in include it (await the query's
   * invalidation), so the note does not disappear between "Adding…" and the list. Leave out to show the
   * notes without the box, for an admin who may not add one.
   */
  onAdd?: ((message: string) => Promise<void>) | undefined;
  /** Shown instead of the list when there are no notes. */
  emptyText?: string | undefined;
};

/** "16 Dec 2026, 14:05", in the admin's own time zone. */
function writtenAtText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

/** A copy of the notes, oldest first; notes written at the same moment keep their order. */
export function oldestFirst(notes: readonly ThreadNote[]): ThreadNote[] {
  return [...notes].sort(
    (first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt),
  );
}

/** One note: who wrote it and when, then its text. */
function NoteItem({ note }: { note: ThreadNote }): JSX.Element {
  return (
    <li className="flex flex-col gap-1 rounded-md bg-surf2 px-4 py-3">
      <p className="text-meta text-mute">
        <span className="font-semibold text-ink">{note.authorName ?? 'A removed admin'}</span>
        {' · '}
        <time dateTime={note.createdAt}>{writtenAtText(note.createdAt)}</time>
      </p>
      <p className="text-body-sm break-words whitespace-pre-wrap text-ink">{note.message}</p>
    </li>
  );
}

/** The note being saved, shown at once at the end of the thread. */
function PendingNoteItem({ message }: { message: string }): JSX.Element {
  return (
    <li aria-busy="true" className="flex flex-col gap-1 rounded-md bg-surf2 px-4 py-3 opacity-70">
      <p className="flex items-center gap-1.5 text-meta text-mute">
        <LoaderCircle aria-hidden="true" className="size-3.5 motion-safe:animate-spin" />
        Adding…
      </p>
      <p className="text-body-sm break-words whitespace-pre-wrap text-ink">{message}</p>
    </li>
  );
}

type NoteComposerProps = {
  maxLength: number;
  onAdd: (message: string) => Promise<void>;
  /** Tells the thread which note is being saved, or `null` when none is. */
  onPendingChange: (message: string | null) => void;
};

/**
 * The box under the thread. The note shows in the thread while it saves and the box is emptied for the
 * next one; if the save fails, the text comes back into the box with the reason, so nothing typed is lost.
 */
function NoteComposer({ maxLength, onAdd, onPendingChange }: NoteComposerProps): JSX.Element {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  async function addNote(): Promise<void> {
    if (isSaving) {
      return;
    }
    const found = noteProblem(draft, maxLength);
    setProblem(found);
    if (found !== null) {
      box.current?.focus();
      return;
    }
    const message = cleanNote(draft);
    setFailure(null);
    setAnnouncement('');
    setIsSaving(true);
    onPendingChange(message);
    setDraft('');
    try {
      await onAdd(message);
      setAnnouncement('Note added.');
    } catch (error) {
      setDraft(message);
      setFailure({ error });
      box.current?.focus();
    } finally {
      setIsSaving(false);
      onPendingChange(null);
    }
  }

  // Ctrl + Enter (Cmd + Enter on a Mac) adds the note; Enter alone starts a new line.
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void addNote();
    }
  }

  const hintId = `${id}-hint`;
  const problemId = `${id}-problem`;
  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void addNote();
      }}
    >
      <Field htmlFor={id} label="Add a note">
        <Textarea
          ref={box}
          id={id}
          rows={3}
          value={draft}
          aria-invalid={problem === null ? undefined : true}
          aria-describedby={problem === null ? hintId : `${hintId} ${problemId}`}
          onChange={(event) => {
            setDraft(event.target.value);
            if (problem !== null) {
              setProblem(noteProblem(event.target.value, maxLength));
            }
          }}
          onKeyDown={handleKeyDown}
        />
        <p id={hintId} className="text-meta text-mute">
          Only staff see notes. Plain text; Ctrl + Enter (⌘ + Enter on a Mac) adds it.
        </p>
        {problem === null ? null : (
          <p id={problemId} className="text-meta text-danger">
            {problem}
          </p>
        )}
      </Field>
      {failure === null ? null : <FormErrorBanner error={failure.error} />}
      <div className="flex items-center justify-end gap-3">
        <p role="status" className="sr-only">
          {announcement}
        </p>
        <Button type="submit" variant="accent" disabled={isSaving}>
          {isSaving ? (
            <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />
          ) : null}
          {isSaving ? 'Adding…' : 'Add note'}
        </Button>
      </div>
    </form>
  );
}

/**
 * The internal notes of one item and, for an admin who may write, the box to add one. Reusable by the
 * submission review screen, the contact inbox and the game reports inbox.
 */
export function NotesThread({
  label,
  notes,
  maxLength,
  onAdd,
  emptyText = 'No notes yet.',
}: NotesThreadProps): JSX.Element {
  // The note being saved, and how many notes the thread had when its save started. Once the saved note
  // arrives in `notes` (the caller reloads them before the save resolves), the pending copy is hidden, so the
  // note never shows twice.
  const [pending, setPending] = useState<{ message: string; notesBefore: number } | null>(null);
  const shown = oldestFirst(notes);
  const pendingMessage =
    pending !== null && shown.length <= pending.notesBefore ? pending.message : null;
  const isEmpty = shown.length === 0 && pendingMessage === null;
  return (
    <div className="flex flex-col gap-4">
      {isEmpty ? (
        <p className="text-body-sm text-mute">{emptyText}</p>
      ) : (
        <ol aria-label={label} className="flex flex-col gap-3">
          {shown.map((note) => (
            <NoteItem key={note.id} note={note} />
          ))}
          {pendingMessage === null ? null : <PendingNoteItem message={pendingMessage} />}
        </ol>
      )}
      {onAdd === undefined ? null : (
        <NoteComposer
          maxLength={maxLength}
          onAdd={onAdd}
          onPendingChange={(message) => {
            setPending(message === null ? null : { message, notesBefore: notes.length });
          }}
        />
      )}
    </div>
  );
}
