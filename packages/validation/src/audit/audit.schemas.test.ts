import { describe, expect, it } from 'vitest';

import {
  AUDIT_ACTIONS,
  AuditLogEntrySchema,
  AuditLogListItemSchema,
  ListAuditLogsQuerySchema,
} from './audit.schemas.js';

const ID = '0190f0f0-0000-7000-8000-00000000000a';

const ITEM = {
  id: ID,
  createdAt: '2026-12-17T10:00:00.000Z',
  admin: { id: ID, displayName: 'Ana', email: 'ana@zappyo.test' },
  action: 'games.published',
  entityType: 'game',
  entityId: ID,
  summary: 'Published Car Racing',
};

describe('AUDIT_ACTIONS', () => {
  it('names each action once, as area.action in snake_case', () => {
    expect(new Set(AUDIT_ACTIONS).size).toBe(AUDIT_ACTIONS.length);
    for (const action of AUDIT_ACTIONS) {
      expect(action).toMatch(/^[a-z_-]+(\.[a-z_]+)+$/);
    }
    expect(AUDIT_ACTIONS).toContain('settings.updated');
  });
});

describe('ListAuditLogsQuerySchema', () => {
  it('filters by admin, action, entity and date range, paged', () => {
    expect(
      ListAuditLogsQuerySchema.parse({
        adminUserId: ID,
        action: 'games.published',
        entityType: 'game',
        entityId: ID,
        from: '2026-12-01',
        to: '2026-12-17',
        page: '2',
      }),
    ).toMatchObject({ page: 2, pageSize: 24, action: 'games.published' });
    expect(ListAuditLogsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 24 });
  });

  it('refuses an unknown action, a bad entity type and a backwards or too long range', () => {
    expect(ListAuditLogsQuerySchema.safeParse({ action: 'games.stolen' }).success).toBe(false);
    expect(ListAuditLogsQuerySchema.safeParse({ entityType: 'Game Build' }).success).toBe(false);
    expect(
      ListAuditLogsQuerySchema.safeParse({ from: '2026-12-17', to: '2026-12-01' }).success,
    ).toBe(false);
    expect(
      ListAuditLogsQuerySchema.safeParse({ from: '2024-01-01', to: '2026-12-01' }).success,
    ).toBe(false);
    expect(ListAuditLogsQuerySchema.safeParse({ from: '2026-12-01' }).success).toBe(true);
  });
});

describe('audit entries', () => {
  it('list the system as a null admin and keep an action no longer in the list', () => {
    expect(
      AuditLogListItemSchema.safeParse({ ...ITEM, admin: null, action: 'old.action' }).success,
    ).toBe(true);
  });

  it('show before and after as JSON and never the IP hash', () => {
    const entry = AuditLogEntrySchema.parse({
      ...ITEM,
      before: { title: 'Car Racing' },
      after: { title: 'Car Racing 2', apiKey: '[removed]' },
      details: { reason: 'typo' },
      userAgent: 'Mozilla/5.0',
      requestId: 'req-1',
      ipHash: 'abc',
    });
    expect(entry).not.toHaveProperty('ipHash');
    expect(entry.after).toEqual({ title: 'Car Racing 2', apiKey: '[removed]' });
  });
});
