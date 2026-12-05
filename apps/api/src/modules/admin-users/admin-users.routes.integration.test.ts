import {
  AdminCurrentSessionSchema,
  AdminUserSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  SUPER_ADMIN_ROLE_KEY,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { sha256Hex } from '#src/common/crypto/index.js';
import type { AdminInvite } from '#src/modules/admin-users/index.js';
import { ADMIN_COOKIE } from '#test/helpers/admin-requests.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createAdminSession, createAdminUser } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';
import { encryptForTest } from '#test/helpers/test-secrets.js';

const database = useTestDatabase();
const redis = useTestRedis();

const AdminBody = dataOf(AdminUserSchema);
const AdminList = listOf(AdminUserSchema);
const SessionBody = dataOf(AdminCurrentSessionSchema);

type InviteApp = TestApp & { invites: AdminInvite[] };

async function adminApp(): Promise<InviteApp> {
  const invites: AdminInvite[] = [];
  const testApp = await buildTestApp({
    database: database.client,
    redis,
    inviteSender: {
      send: (invite) => {
        invites.push(invite);
        return Promise.resolve();
      },
    },
  });
  return { ...testApp, invites };
}

async function roleId(key: string): Promise<string> {
  return (await database.client.role.findUniqueOrThrow({ where: { key } })).id;
}

function superAdmin(): Promise<SignedInAdmin> {
  return loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
}

function send(
  testApp: TestApp,
  actor: SignedInAdmin,
  method: 'GET' | 'POST' | 'PATCH',
  url: string,
  payload?: object,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: actor.cookies,
    ...(method === 'GET' ? {} : { headers: actor.writeHeaders }),
    ...(payload === undefined ? {} : { payload }),
  });
}

async function adminOf(testApp: TestApp, actor: SignedInAdmin, adminUserId: string) {
  const response = await send(testApp, actor, 'GET', `/v1/admin/admin-users/${adminUserId}`);
  return AdminBody.parse(response.json()).data;
}

function errorCode(response: { json: () => unknown }): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

describe('listing and reading admins', () => {
  it('lists admins with their roles, filters by text and status', async () => {
    const testApp = await adminApp();
    const actor = await superAdmin();
    const disabled = await createAdminUser(database.client, {
      email: 'filter-me@example.com',
      displayName: 'Filter Me',
      isActive: false,
      roleKeys: ['game-manager'],
    });

    const all = AdminList.parse(
      (await send(testApp, actor, 'GET', '/v1/admin/admin-users?pageSize=100')).json(),
    );
    expect(all.data.map((admin) => admin.id)).toEqual(
      expect.arrayContaining([actor.adminUserId, disabled.id]),
    );

    const found = AdminList.parse(
      (
        await send(testApp, actor, 'GET', '/v1/admin/admin-users?q=FILTER-ME&status=disabled')
      ).json(),
    );
    expect(found.data).toHaveLength(1);
    expect(found.data[0]).toMatchObject({
      id: disabled.id,
      status: 'DISABLED',
      roles: [{ key: 'game-manager', name: 'Game Manager' }],
    });
    expect(found.meta.total).toBe(1);
    await testApp.close();
  });

  it('answers 404 for an admin that does not exist', async () => {
    const testApp = await adminApp();
    const actor = await superAdmin();
    const response = await send(
      testApp,
      actor,
      'GET',
      '/v1/admin/admin-users/0190f0f0-0000-7000-8000-00000000abcd',
    );
    expect(response.statusCode).toBe(404);
    await testApp.close();
  });
});

describe('inviting an admin', () => {
  it('creates the account without a password, stores a 72-hour invite and sends the link once', async () => {
    const testApp = await adminApp();
    const actor = await superAdmin();

    const response = await send(testApp, actor, 'POST', '/v1/admin/admin-users', {
      email: 'New.Person@Example.com',
      displayName: 'New Person',
      roleIds: [await roleId('content-manager')],
    });

    expect(response.statusCode).toBe(201);
    const created = AdminBody.parse(response.json()).data;
    expect(created).toMatchObject({
      email: 'new.person@example.com',
      status: 'INVITED',
      isTwoFactorEnrolled: false,
      roles: [{ key: 'content-manager' }],
    });
    expect(testApp.invites).toHaveLength(1);
    const link = new URL(testApp.invites[0]?.inviteUrl ?? '');
    expect(link.origin + link.pathname).toBe('https://admin.zappyo.test/reset-password');
    const token = link.searchParams.get('token') ?? '';
    const stored = await database.client.adminAuthToken.findUniqueOrThrow({
      where: { tokenHash: sha256Hex(token) },
    });
    expect(stored).toMatchObject({ adminUserId: created.id, purpose: 'INVITE', usedAt: null });
    expect(stored.expiresAt.getTime() - stored.createdAt.getTime()).toBeGreaterThan(71 * 3_600_000);
    expect(JSON.stringify(await database.client.auditLog.findMany())).not.toContain(token);
    const entry = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'admin_users.invited', entityId: created.id },
    });
    expect(entry.adminUserId).toBe(actor.adminUserId);
    await testApp.close();
  });

  it('refuses an email that is already used and a role that does not exist', async () => {
    const testApp = await adminApp();
    const actor = await superAdmin();
    const existing = await createAdminUser(database.client);

    const taken = await send(testApp, actor, 'POST', '/v1/admin/admin-users', {
      email: existing.email.toUpperCase(),
      displayName: 'Copy',
      roleIds: [await roleId('game-manager')],
    });
    expect(taken.statusCode).toBe(409);
    expect(errorCode(taken)).toBe('ALREADY_EXISTS');

    const unknownRole = await send(testApp, actor, 'POST', '/v1/admin/admin-users', {
      email: 'someone-else@example.com',
      displayName: 'Someone',
      roleIds: ['0190f0f0-0000-7000-8000-00000000abcd'],
    });
    expect(unknownRole.statusCode).toBe(400);
    expect(testApp.invites).toHaveLength(0);
    await testApp.close();
  });

  it('refuses to give a role with permissions the inviting admin does not hold', async () => {
    const testApp = await adminApp();
    const limited = await loginAsAdmin(database.client, {
      permissions: ['admin-users.manage', 'games.view'],
    });

    const response = await send(testApp, limited, 'POST', '/v1/admin/admin-users', {
      email: 'escalation@example.com',
      displayName: 'Escalation',
      roleIds: [await roleId(SUPER_ADMIN_ROLE_KEY)],
    });
    expect(response.statusCode).toBe(403);
    expect(
      await database.client.adminUser.count({ where: { email: 'escalation@example.com' } }),
    ).toBe(0);
    await testApp.close();
  });
});

describe('changing an admin', () => {
  it('renames with the loaded updatedAt and refuses a stale one', async () => {
    const testApp = await adminApp();
    const actor = await superAdmin();
    const target = await createAdminUser(database.client, { roleKeys: ['game-manager'] });
    const loaded = await adminOf(testApp, actor, target.id);

    const renamed = await send(testApp, actor, 'PATCH', `/v1/admin/admin-users/${target.id}`, {
      displayName: 'Renamed',
      updatedAt: loaded.updatedAt,
    });
    expect(renamed.statusCode).toBe(200);
    expect(AdminBody.parse(renamed.json()).data.displayName).toBe('Renamed');

    const stale = await send(testApp, actor, 'PATCH', `/v1/admin/admin-users/${target.id}`, {
      displayName: 'Again',
      updatedAt: loaded.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale)).toBe('STALE_UPDATE');
    await testApp.close();
  });

  it('changing roles ends the admin’s sessions, so the cached permissions are gone at once', async () => {
    const testApp = await adminApp();
    const actor = await superAdmin();
    const target = await createAdminUser(database.client, { roleKeys: ['game-manager'] });
    const session = await createAdminSession(database.client, target.id);
    const readSession = () =>
      testApp.app.inject({
        url: '/v1/admin/auth/session',
        cookies: { [ADMIN_COOKIE]: session.token },
      });
    expect(SessionBody.parse((await readSession()).json()).data.permissions).toContain(
      'games.edit',
    );

    const loaded = await adminOf(testApp, actor, target.id);
    const changed = await send(testApp, actor, 'PATCH', `/v1/admin/admin-users/${target.id}`, {
      roleIds: [await roleId('analytics-viewer')],
      updatedAt: loaded.updatedAt,
    });
    expect(changed.statusCode).toBe(200);
    expect(AdminBody.parse(changed.json()).data.roles.map((role) => role.key)).toEqual([
      'analytics-viewer',
    ]);
    expect((await readSession()).statusCode).toBe(401);
    await testApp.close();
  });

  it('disabling ends the sessions and stops sign-in; enabling allows it again', async () => {
    const testApp = await adminApp();
    const actor = await superAdmin();
    const target = await createAdminUser(database.client, {
      roleKeys: ['game-manager'],
      totpSecretEncrypted: encryptForTest('JBSWY3DPEHPK3PXP'),
    });
    const session = await createAdminSession(database.client, target.id);

    const disabled = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/admin-users/${target.id}/disable`,
    );
    expect(AdminBody.parse(disabled.json()).data.status).toBe('DISABLED');
    const after = await testApp.app.inject({
      url: '/v1/admin/auth/session',
      cookies: { [ADMIN_COOKIE]: session.token },
    });
    expect(after.statusCode).toBe(401);
    expect(
      await database.client.adminSession.count({
        where: { adminUserId: target.id, revokedAt: null },
      }),
    ).toBe(0);

    const enabled = await send(testApp, actor, 'POST', `/v1/admin/admin-users/${target.id}/enable`);
    expect(AdminBody.parse(enabled.json()).data.status).toBe('ACTIVE');
    const actions = await database.client.auditLog.findMany({
      where: { entityId: target.id },
      orderBy: { id: 'asc' },
      select: { action: true },
    });
    expect(actions.map((row) => row.action)).toEqual([
      'admin_users.disabled',
      'admin_users.enabled',
    ]);
    await testApp.close();
  });

  it('refuses to disable your own account', async () => {
    const testApp = await adminApp();
    const actor = await superAdmin();
    const response = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/admin-users/${actor.adminUserId}/disable`,
    );
    expect(response.statusCode).toBe(422);
    await testApp.close();
  });

  it('refuses to manage an admin with more permissions than the acting admin', async () => {
    const testApp = await adminApp();
    const limited = await loginAsAdmin(database.client, {
      permissions: ['admin-users.manage', 'games.view'],
    });
    const stronger = await createAdminUser(database.client, { roleKeys: ['administrator'] });

    const response = await send(
      testApp,
      limited,
      'POST',
      `/v1/admin/admin-users/${stronger.id}/disable`,
    );
    expect(response.statusCode).toBe(403);
    await testApp.close();
  });
});

describe('the last Super Admin', () => {
  it('cannot be disabled or lose the role, but can once another Super Admin exists', async () => {
    const testApp = await adminApp();
    const other = await superAdmin();
    const last = await createAdminUser(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
    // Leave exactly two Super Admins in this file's database: `other` (acting) and `last`.
    await database.client.adminUserRole.deleteMany({
      where: {
        role: { key: SUPER_ADMIN_ROLE_KEY },
        adminUserId: { notIn: [other.adminUserId, last.id] },
      },
    });
    // `other` loses the role through the database, so `last` is the only one who can sign in.
    await database.client.adminUser.update({
      where: { id: other.adminUserId },
      data: { passwordHash: null },
    });

    const disable = await send(testApp, other, 'POST', `/v1/admin/admin-users/${last.id}/disable`);
    expect(disable.statusCode).toBe(422);
    expect(errorCode(disable)).toBe('LAST_SUPER_ADMIN');

    const loaded = await adminOf(testApp, other, last.id);
    const demote = await send(testApp, other, 'PATCH', `/v1/admin/admin-users/${last.id}`, {
      roleIds: [await roleId('administrator')],
      updatedAt: loaded.updatedAt,
    });
    expect(demote.statusCode).toBe(422);
    expect(errorCode(demote)).toBe('LAST_SUPER_ADMIN');

    await database.client.adminUser.update({
      where: { id: other.adminUserId },
      data: { passwordHash: 'restored' },
    });
    const allowed = await send(testApp, other, 'POST', `/v1/admin/admin-users/${last.id}/disable`);
    expect(allowed.statusCode).toBe(200);
    await testApp.close();
  });
});

describe('resetting two-factor', () => {
  it('clears the secret and recovery codes and ends the sessions', async () => {
    const testApp = await adminApp();
    const actor = await superAdmin();
    const target = await createAdminUser(database.client, {
      roleKeys: ['game-manager'],
      totpSecretEncrypted: encryptForTest('JBSWY3DPEHPK3PXP'),
    });
    await database.client.adminRecoveryCode.create({
      data: { adminUserId: target.id, codeHash: sha256Hex('code') },
    });
    await createAdminSession(database.client, target.id);

    const response = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/admin-users/${target.id}/reset-totp`,
    );
    expect(response.statusCode).toBe(200);
    expect(AdminBody.parse(response.json()).data.isTwoFactorEnrolled).toBe(false);
    const row = await database.client.adminUser.findUniqueOrThrow({ where: { id: target.id } });
    expect(row).toMatchObject({ totpSecretEncrypted: null, totpEnrolledAt: null });
    expect(
      await database.client.adminRecoveryCode.count({ where: { adminUserId: target.id } }),
    ).toBe(0);
    expect(
      await database.client.adminSession.count({
        where: { adminUserId: target.id, revokedAt: null },
      }),
    ).toBe(0);
    await testApp.close();
  });

  it('refuses to reset your own two-factor', async () => {
    const testApp = await adminApp();
    const actor = await superAdmin();
    const response = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/admin-users/${actor.adminUserId}/reset-totp`,
    );
    expect(response.statusCode).toBe(422);
    await testApp.close();
  });
});
