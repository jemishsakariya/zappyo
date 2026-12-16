import { describe, expect, it } from 'vitest';

import { sampleContactMessage, sampleInboxEvent } from '@/test/inbox-samples';

import { InboxListStatusSchema, apiStatusOf, inboxNotesOf, inboxTimelineOf } from './inbox-list';
import { triageBody } from './inbox-triage';

describe('the inbox status in the URL', () => {
  it('opens on the open items, and sends no status for all of them', () => {
    expect(InboxListStatusSchema.parse(undefined)).toBe('OPEN');
    expect(apiStatusOf('OPEN')).toBe('OPEN');
    expect(apiStatusOf('RESOLVED')).toBe('RESOLVED');
    expect(apiStatusOf('ALL')).toBeUndefined();
  });
});

describe('the events of an item', () => {
  const events = [
    sampleInboxEvent({ id: 'n1', message: 'First note' }),
    sampleInboxEvent({
      id: 's1',
      kind: 'STATUS',
      fromValue: 'NEW',
      toValue: 'DISMISSED',
      message: 'Spam',
      admin: null,
    }),
    sampleInboxEvent({
      id: 'p1',
      kind: 'PRIORITY',
      fromValue: 'NORMAL',
      toValue: 'HIGH',
      message: '',
    }),
    sampleInboxEvent({ id: 'r1', kind: 'RESOLUTION', message: 'Refund sent' }),
    sampleInboxEvent({ id: 'r2', kind: 'RESOLUTION', message: '' }),
  ];

  it('gives the notes to the thread, with their author', () => {
    expect(inboxNotesOf(events)).toEqual([
      {
        id: 'n1',
        message: 'First note',
        authorName: 'Rita Support',
        createdAt: '2026-12-15T10:00:00.000Z',
      },
    ]);
  });

  it('gives the changes to the history: a status change keeps its reason, a resolution its text', () => {
    const entries = inboxTimelineOf(events);
    expect(
      entries.map((entry) => [entry.field, entry.fromValue, entry.toValue, entry.reason]),
    ).toEqual([
      ['Status', 'NEW', 'DISMISSED', 'Spam'],
      ['Priority', 'NORMAL', 'HIGH', null],
      ['Resolution', null, null, 'Refund sent'],
      ['Resolution', null, null, 'The resolution was cleared.'],
    ]);
    expect(entries[0]?.actorName).toBeNull();
  });
});

describe('triageBody', () => {
  const item = sampleContactMessage({ resolution: 'Old' });
  const same = { status: item.status, priority: item.priority, resolution: 'Old', reason: '' };

  it('sends nothing when nothing changed, even with a reason typed', () => {
    expect(triageBody(item, same)).toBeNull();
    expect(triageBody(item, { ...same, reason: 'Why' })).toBeNull();
  });

  it('sends only what changed, with the loaded updatedAt, and the reason with a status change', () => {
    expect(triageBody(item, { ...same, priority: 'HIGH', resolution: 'New' })).toEqual({
      priority: 'HIGH',
      resolution: 'New',
      updatedAt: item.updatedAt,
    });
    expect(triageBody(item, { ...same, status: 'DISMISSED', reason: 'Spam' })).toEqual({
      status: 'DISMISSED',
      note: 'Spam',
      updatedAt: item.updatedAt,
    });
    expect(triageBody(item, { ...same, status: 'IN_PROGRESS' })).toEqual({
      status: 'IN_PROGRESS',
      updatedAt: item.updatedAt,
    });
  });
});
