import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StatusBadge } from '@/components/status-badge';
import { attributeOf, textOf } from '@/test/dom-text';

import { newestFirst, StatusTimeline, type TimelineEntry } from './status-timeline';

/** A submission's status history as the API lists it: oldest first. */
const SUBMISSION_HISTORY: TimelineEntry[] = [
  {
    id: 'h1',
    createdAt: '2026-12-10T08:00:00.000Z',
    actorName: 'The developer',
    fromValue: null,
    toValue: 'PENDING_EMAIL_VERIFICATION',
    reason: null,
  },
  {
    id: 'h2',
    createdAt: '2026-12-10T09:15:00.000Z',
    actorName: null,
    fromValue: 'SCANNING',
    toValue: 'PENDING_REVIEW',
    reason: null,
  },
  {
    id: 'h3',
    createdAt: '2026-12-12T14:05:00.000Z',
    actorName: 'Rita Reviewer',
    fromValue: 'PENDING_REVIEW',
    toValue: 'REJECTED',
    reason: 'The game uses <b>music</b> it has no licence for.\nSee the guidelines.',
  },
];

/** A status change made by an admin at this time. */
function change(id: string, createdAt: string): TimelineEntry {
  return {
    id,
    createdAt,
    actorName: 'Sam Staff',
    fromValue: 'PENDING_REVIEW',
    toValue: 'APPROVED',
    reason: null,
  };
}

function shownItems(label = 'Status history'): HTMLElement[] {
  return within(screen.getByRole('list', { name: label })).getAllByRole('listitem');
}

describe('newestFirst', () => {
  it('orders by time, newest first, and keeps the later of two changes at the same moment on top', () => {
    const sameMoment = '2026-12-12T14:05:00.000Z';
    const entries: TimelineEntry[] = [
      change('b', sameMoment),
      ...SUBMISSION_HISTORY,
      change('a', sameMoment),
    ];
    expect(newestFirst(entries).map((entry) => entry.id)).toEqual(['a', 'h3', 'b', 'h2', 'h1']);
    expect(entries.map((entry) => entry.id)).toEqual(['b', 'h1', 'h2', 'h3', 'a']);
  });
});

describe('StatusTimeline', () => {
  it('shows the changes newest first, whatever order they arrive in', () => {
    render(
      <StatusTimeline
        label="Status history"
        entries={[SUBMISSION_HISTORY[1], SUBMISSION_HISTORY[2], SUBMISSION_HISTORY[0]].flatMap(
          (entry) => entry ?? [],
        )}
      />,
    );
    expect(shownItems().map((item) => attributeOf(item.querySelector('time'), 'datetime'))).toEqual(
      ['2026-12-12T14:05:00.000Z', '2026-12-10T09:15:00.000Z', '2026-12-10T08:00:00.000Z'],
    );
  });

  it('says who made each change, when, from what to what, and why', () => {
    render(
      <StatusTimeline
        label="Status history"
        entries={SUBMISSION_HISTORY}
        renderValue={(value) => <StatusBadge kind="submission" status={value} />}
      />,
    );
    const [rejected, reviewed, created] = shownItems();
    expect(textOf(rejected)).toContain('changed from');
    expect(within(rejected ?? document.body).getByText('Needs review')).toBeDefined();
    expect(within(rejected ?? document.body).getByText('Rejected')).toBeDefined();
    expect(textOf(rejected)).toContain('Rita Reviewer');
    expect(textOf(rejected?.querySelector('time'))).toContain('2026');

    expect(textOf(reviewed)).toContain('System');
    expect(textOf(created)).toContain('set to');
    expect(textOf(created)).not.toContain('changed from');
    expect(within(created ?? document.body).getByText('Awaiting email check')).toBeDefined();
    expect(textOf(created)).toContain('The developer');
  });

  it('shows a reason containing markup as text, line breaks kept', () => {
    const { container } = render(
      <StatusTimeline label="Status history" entries={SUBMISSION_HISTORY} />,
    );
    const reason = within(shownItems()[0] ?? document.body).getByText(/music/);
    expect(textOf(reason)).toBe(
      'The game uses <b>music</b> it has no licence for.\nSee the guidelines.',
    );
    expect(reason.classList.contains('whitespace-pre-wrap')).toBe(true);
    expect(container.querySelector('b')).toBeNull();
  });

  it('names what changed in a history of several things, such as an inbox item', () => {
    render(
      <StatusTimeline
        label="History of this report"
        entries={[
          {
            id: 'e1',
            createdAt: '2026-12-14T10:00:00.000Z',
            actorName: 'Sam Staff',
            field: 'Priority',
            fromValue: 'Normal',
            toValue: 'High',
            reason: null,
          },
          {
            id: 'e2',
            createdAt: '2026-12-15T10:00:00.000Z',
            actorName: 'Sam Staff',
            field: 'Resolution',
            fromValue: null,
            toValue: null,
            reason: 'Fixed by the developer in a new build.',
          },
        ]}
      />,
    );
    const [resolution, priority] = shownItems('History of this report');
    expect(textOf(resolution)).toContain('Resolution:');
    expect(textOf(resolution)).toContain('Fixed by the developer in a new build.');
    expect(textOf(priority)).toContain('Priority:');
    expect(textOf(priority)).toContain('changed fromNormal');
    expect(textOf(priority)).toContain('toHigh');
  });

  it('says when nothing has changed yet', () => {
    render(<StatusTimeline label="Status history" entries={[]} emptyText="No changes yet." />);
    expect(screen.getByText('No changes yet.')).toBeDefined();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
