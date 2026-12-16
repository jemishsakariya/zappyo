'use client';

import { useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { NotesThread, type ThreadNote } from '@/components/notes-thread';
import { StatusBadge } from '@/components/status-badge';
import { StatusTimeline, type TimelineEntry } from '@/components/status-timeline';
import { ApiError } from '@/services/api-error';

/*
 * The notes thread and the status timeline (P6-AD-01) on make-believe data, for review and the browser
 * tests. A save takes a moment; "Fail the next note" makes the next one fail, to show the text coming back.
 */

const NOTE_MAX_LENGTH = 2000;

const NOTES: ThreadNote[] = [
  {
    id: 'gallery-note-1',
    message: 'Plays well on a phone. The <b>pause</b> button is hard to reach.',
    authorName: 'Rita Reviewer',
    createdAt: '2026-12-14T09:00:00.000Z',
  },
];

const HISTORY: TimelineEntry[] = [
  {
    id: 'gallery-change-1',
    createdAt: '2026-12-10T08:00:00.000Z',
    actorName: 'The developer',
    fromValue: null,
    toValue: 'PENDING_EMAIL_VERIFICATION',
    reason: null,
  },
  {
    id: 'gallery-change-2',
    createdAt: '2026-12-10T09:15:00.000Z',
    actorName: null,
    fromValue: 'SCANNING',
    toValue: 'PENDING_REVIEW',
    reason: null,
  },
  {
    id: 'gallery-change-3',
    createdAt: '2026-12-12T14:05:00.000Z',
    actorName: 'Rita Reviewer',
    fromValue: 'PENDING_REVIEW',
    toValue: 'CHANGES_REQUESTED',
    reason: 'Please add a pause button that works with the keyboard.',
  },
];

const SAVE_FAILED = new ApiError({
  status: 503,
  code: 'SERVICE_UNAVAILABLE',
  message: 'The note could not be saved right now. Please try again.',
  requestId: 'req-gallery-note',
});

export function NotesTimelineDemo(): JSX.Element {
  const [notes, setNotes] = useState(NOTES);
  const [failNext, setFailNext] = useState(false);

  async function addNote(message: string): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (failNext) {
      setFailNext(false);
      throw SAVE_FAILED;
    }
    setNotes((current) => [
      ...current,
      {
        id: `gallery-note-${String(current.length + 1)}`,
        message,
        authorName: 'You',
        createdAt: new Date().toISOString(),
      },
    ]);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-3">
        <h3 className="text-body font-semibold">Internal notes</h3>
        <NotesThread
          label="Internal notes"
          notes={notes}
          maxLength={NOTE_MAX_LENGTH}
          onAdd={addNote}
        />
        <Button
          size="sm"
          className="self-start"
          aria-pressed={failNext}
          onClick={() => {
            setFailNext((current) => !current);
          }}
        >
          Fail the next note
        </Button>
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-body font-semibold">Status history</h3>
        <StatusTimeline
          label="Status history"
          entries={HISTORY}
          renderValue={(value) => <StatusBadge kind="submission" status={value} />}
        />
      </div>
    </div>
  );
}
