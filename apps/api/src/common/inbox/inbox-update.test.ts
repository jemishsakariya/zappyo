import { describe, expect, it } from 'vitest';

import { inboxStatusWhere, planInboxUpdate, userAgentOf, type InboxState } from './inbox-update.js';

const NOW = new Date('2026-12-16T10:00:00.000Z');
const OPEN: InboxState = { status: 'NEW', priority: 'NORMAL', resolution: '', resolvedAt: null };

describe('planInboxUpdate', () => {
  it('records each real change as one event, in a fixed order, with the note as the status reason', () => {
    const plan = planInboxUpdate(
      OPEN,
      { note: 'Called back.', resolution: 'Fixed the link.', priority: 'HIGH', status: 'RESOLVED' },
      NOW,
    );
    expect(plan.change).toEqual({
      status: 'RESOLVED',
      resolvedAt: NOW,
      priority: 'HIGH',
      resolution: 'Fixed the link.',
    });
    expect(plan.statusChanged).toBe(true);
    expect(plan.events).toEqual([
      { kind: 'STATUS', fromValue: 'NEW', toValue: 'RESOLVED', message: 'Called back.' },
      { kind: 'PRIORITY', fromValue: 'NORMAL', toValue: 'HIGH', message: '' },
      { kind: 'RESOLUTION', fromValue: null, toValue: null, message: 'Fixed the link.' },
    ]);
  });

  it('keeps a note as a NOTE after other changes when the status does not change', () => {
    const plan = planInboxUpdate(
      OPEN,
      { note: 'Urgent now.', priority: 'HIGH', status: 'NEW' },
      NOW,
    );
    expect(plan.events).toEqual([
      { kind: 'PRIORITY', fromValue: 'NORMAL', toValue: 'HIGH', message: '' },
      { kind: 'NOTE', fromValue: null, toValue: null, message: 'Urgent now.' },
    ]);
  });

  it('changes nothing for values sent unchanged', () => {
    const plan = planInboxUpdate(OPEN, { status: 'NEW', priority: 'NORMAL', resolution: '' }, NOW);
    expect(plan).toEqual({ change: {}, statusChanged: false, events: [] });
  });

  it('keeps a note alone as a NOTE event', () => {
    const plan = planInboxUpdate(OPEN, { note: 'Waiting for a reply.' }, NOW);
    expect(plan.change).toEqual({});
    expect(plan.events.map((event) => event.kind)).toEqual(['NOTE']);
  });

  it('clears resolvedAt when an item is opened again, and keeps it between closed statuses', () => {
    const resolved: InboxState = { ...OPEN, status: 'RESOLVED', resolvedAt: NOW };
    expect(planInboxUpdate(resolved, { status: 'IN_PROGRESS' }, NOW).change).toEqual({
      status: 'IN_PROGRESS',
      resolvedAt: null,
    });
    expect(planInboxUpdate(resolved, { status: 'DISMISSED' }, NOW).change).toEqual({
      status: 'DISMISSED',
    });
  });
});

describe('inboxStatusWhere', () => {
  it('reads OPEN as NEW or IN_PROGRESS, and passes one status through', () => {
    expect(inboxStatusWhere(undefined)).toEqual({});
    expect(inboxStatusWhere('OPEN')).toEqual({ status: { in: ['NEW', 'IN_PROGRESS'] } });
    expect(inboxStatusWhere('DISMISSED')).toEqual({ status: 'DISMISSED' });
  });
});

describe('userAgentOf', () => {
  it('keeps at most 512 characters', () => {
    expect(userAgentOf(undefined)).toBeNull();
    expect(userAgentOf('a'.repeat(600))).toHaveLength(512);
  });
});
