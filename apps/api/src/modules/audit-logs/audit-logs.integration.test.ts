/**
 * P7-BE-09: the audit log viewer against a real database — the filters, paging, one entry with its values
 * before and after and never the IP hash, the `audit-logs.view` permission, and the append-only rule the
 * database itself keeps (an update is refused, a delete still works; decision 0030 section 7).
 */
import { randomUUID } from 'node:crypto';

import {
  AuditLogEntrySchema,
  AuditLogListItemSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

const database = useTestDatabase();

const ListBody = listOf(AuditLogListItemSchema);
const EntryBody = dataOf(AuditLogEntrySchema);

let testApp: TestApp;
let viewer: SignedInAdmin;
let other: SignedInAdmin;
/** The entity every entry of this file is about, so other entries (sign-ins) never get in the way. */
const GAME_ID = randomUUID();

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client });
  viewer = await loginAsAdmin(database.client, { permissions: ['audit-logs.view'] });
  other = await loginAsAdmin(database.client, { permissions: ['games.view'] });
  await database.client.auditLog.createMany({
    data: [
      {
        adminUserId: viewer.adminUserId,
        action: 'games.created',
        entityType: 'game',
        entityId: GAME_ID,
        summary: 'Created the game Car Racing',
        details: { after: { title: 'Car Racing' } },
        ipHash: 'hash-of-an-address',
        userAgent: 'AuditTest/1.0',
        requestId: 'req-1',
        createdAt: new Date('2026-12-10T08:00:00.000Z'),
      },
      {
        adminUserId: other.adminUserId,
        action: 'games.updated',
        entityType: 'game',
        entityId: GAME_ID,
        summary: 'Renamed the game',
        details: {
          before: { title: 'Car Racing' },
          after: { title: 'Car Racing 2' },
          reason: 'Typo',
        },
        createdAt: new Date('2026-12-11T23:59:59.000Z'),
      },
      {
        adminUserId: null,
        action: 'games.deleted_forever',
        entityType: 'game',
        entityId: GAME_ID,
        summary: 'Deleted the game forever after 30 days in the bin',
        createdAt: new Date('2026-12-12T00:00:00.000Z'),
      },
    ],
  });
});

afterAll(async () => {
  await testApp.close();
});

function get(url: string, as: SignedInAdmin = viewer) {
  return testApp.app.inject({ url, cookies: as.cookies });
}

async function list(query: string) {
  const response = await get(`/v1/admin/audit-logs?entityId=${GAME_ID}&${query}`);
  expect(response.statusCode, response.body).toBe(200);
  return ListBody.parse(response.json());
}

describe('GET /v1/admin/audit-logs', () => {
  it('lists the entries newest first, with who acted and no details', async () => {
    const page = await list('');
    expect(page.data.map((item) => item.action)).toEqual([
      'games.deleted_forever',
      'games.updated',
      'games.created',
    ]);
    expect(page.meta).toMatchObject({ page: 1, total: 3 });
    expect(page.data[0]?.admin).toBeNull();
    expect(page.data[2]?.admin).toMatchObject({ id: viewer.adminUserId, email: viewer.email });
    expect(Object.keys(page.data[2] ?? {}).sort()).toEqual(
      ['action', 'admin', 'createdAt', 'entityId', 'entityType', 'id', 'summary'].sort(),
    );
  });

  it('filters by admin, action, entity type and dates (both days included)', async () => {
    expect((await list(`adminUserId=${other.adminUserId}`)).data.map((i) => i.action)).toEqual([
      'games.updated',
    ]);
    expect((await list('action=games.created')).data).toHaveLength(1);
    expect((await list('entityType=game')).data).toHaveLength(3);
    expect((await list('entityType=page')).data).toHaveLength(0);
    expect((await list('from=2026-12-11&to=2026-12-11')).data.map((i) => i.action)).toEqual([
      'games.updated',
    ]);
    expect((await list('from=2026-12-11')).data).toHaveLength(2);
    expect((await list('to=2026-12-10')).data).toHaveLength(1);
  });

  it('pages', async () => {
    const second = await list('page=2&pageSize=2');
    expect(second.data.map((item) => item.action)).toEqual(['games.created']);
    expect(second.meta).toMatchObject({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
  });

  it('refuses an unknown action and a range that ends before it starts', async () => {
    for (const query of ['action=games.flew_away', 'from=2026-12-12&to=2026-12-10']) {
      const response = await get(`/v1/admin/audit-logs?${query}`);
      expect(response.statusCode, query).toBe(400);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('needs audit-logs.view', async () => {
    const response = await get('/v1/admin/audit-logs', other);
    expect(response.statusCode).toBe(403);
    const anonymous = await testApp.app.inject({ url: '/v1/admin/audit-logs' });
    expect(anonymous.statusCode).toBe(401);
  });
});

describe('GET /v1/admin/audit-logs/{auditLogId}', () => {
  it('gives the values before and after, the other facts, and never the IP hash', async () => {
    const { data } = await list('action=games.updated');
    const response = await get(`/v1/admin/audit-logs/${data[0]?.id ?? ''}`);
    expect(response.statusCode, response.body).toBe(200);
    const entry = EntryBody.parse(response.json()).data;
    expect(entry).toMatchObject({
      before: { title: 'Car Racing' },
      after: { title: 'Car Racing 2' },
      details: { reason: 'Typo' },
    });
    expect(response.body).not.toContain('ipHash');

    const created = (await list('action=games.created')).data[0];
    const first = EntryBody.parse((await get(`/v1/admin/audit-logs/${created?.id ?? ''}`)).json());
    expect(first.data).toMatchObject({
      before: null,
      after: { title: 'Car Racing' },
      details: null,
      userAgent: 'AuditTest/1.0',
      requestId: 'req-1',
    });
    expect(JSON.stringify(first)).not.toContain('hash-of-an-address');
  });

  it('answers 404 for an entry that does not exist and 403 without the permission', async () => {
    const missing = await get('/v1/admin/audit-logs/0190f0f0-0000-7000-8000-00000000dead');
    expect(missing.statusCode).toBe(404);
    expect(ErrorBodySchema.parse(missing.json()).error.code).toBe('NOT_FOUND');
    const { data } = await list('');
    expect((await get(`/v1/admin/audit-logs/${data[0]?.id ?? ''}`, other)).statusCode).toBe(403);
  });
});

describe('the audit_logs table', () => {
  it('refuses to change an entry, but an entry can still be deleted', async () => {
    const entry = await database.client.auditLog.create({
      data: { action: 'settings.updated', entityType: 'settings', summary: 'Kept as written' },
    });
    await expect(
      database.client.auditLog.update({ where: { id: entry.id }, data: { summary: 'Rewritten' } }),
    ).rejects.toThrow(/never changed/);
    await expect(
      database.client
        .$executeRaw`UPDATE audit_logs SET summary = 'Rewritten' WHERE id = ${entry.id}::uuid`,
    ).rejects.toThrow(/never changed/);
    expect(
      (await database.client.auditLog.findUniqueOrThrow({ where: { id: entry.id } })).summary,
    ).toBe('Kept as written');

    await database.client.auditLog.delete({ where: { id: entry.id } });
    expect(await database.client.auditLog.findUnique({ where: { id: entry.id } })).toBeNull();
  });
});
