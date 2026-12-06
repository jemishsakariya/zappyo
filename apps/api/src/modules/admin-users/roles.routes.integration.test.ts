import {
  AdminCurrentSessionSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  PERMISSION_KEYS,
  PermissionInfoSchema,
  RoleSchema,
  SUPER_ADMIN_ROLE_KEY,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ADMIN_COOKIE } from '#test/helpers/admin-requests.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createAdminSession, createAdminUser, createRole } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const RoleBody = dataOf(RoleSchema);
const RoleList = listOf(RoleSchema);

async function rolesApp(): Promise<TestApp> {
  return buildTestApp({ database: database.client, redis });
}

function superAdmin(): Promise<SignedInAdmin> {
  return loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
}

function send(
  testApp: TestApp,
  actor: SignedInAdmin,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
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

function errorCode(response: { json: () => unknown }): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

async function roleByKey(key: string) {
  return database.client.role.findUniqueOrThrow({ where: { key } });
}

describe('roles', () => {
  it('lists the built-in roles first, with permissions and holder counts', async () => {
    const testApp = await rolesApp();
    const actor = await superAdmin();
    const list = RoleList.parse(
      (await send(testApp, actor, 'GET', '/v1/admin/roles?pageSize=100')).json(),
    );
    const superAdminRole = list.data.find((role) => role.key === SUPER_ADMIN_ROLE_KEY);
    expect(superAdminRole?.permissions).toHaveLength(PERMISSION_KEYS.length);
    expect(superAdminRole?.adminCount).toBeGreaterThanOrEqual(1);
    expect(list.data.slice(0, 8).every((role) => role.isSystem)).toBe(true);
    await testApp.close();
  });

  it('lists the fixed permissions', async () => {
    const testApp = await rolesApp();
    const actor = await superAdmin();
    const response = await send(testApp, actor, 'GET', '/v1/admin/permissions');
    const permissions = dataOf(z.array(PermissionInfoSchema)).parse(response.json()).data;
    expect(permissions.map((permission) => permission.key)).toEqual([...PERMISSION_KEYS]);
    await testApp.close();
  });

  it('creates a custom role with a key from its name, and refuses the same name twice', async () => {
    const testApp = await rolesApp();
    const actor = await superAdmin();
    const created = await send(testApp, actor, 'POST', '/v1/admin/roles', {
      name: 'Blog Editors',
      permissions: ['blog.manage', 'dashboard.view'],
    });
    expect(created.statusCode).toBe(201);
    expect(RoleBody.parse(created.json()).data).toMatchObject({
      key: 'blog-editors',
      isSystem: false,
      permissions: ['blog.manage', 'dashboard.view'],
      adminCount: 0,
    });

    const again = await send(testApp, actor, 'POST', '/v1/admin/roles', {
      name: 'blog editors',
      permissions: [],
    });
    expect(again.statusCode).toBe(409);
    expect(errorCode(again)).toBe('ALREADY_EXISTS');
    await testApp.close();
  });

  it('refuses a body with a key the contract does not know (kyp/backend/security.md)', async () => {
    const testApp = await rolesApp();
    const actor = await superAdmin();
    const response = await send(testApp, actor, 'POST', '/v1/admin/roles', {
      name: 'Extra key',
      permissions: [],
      isSystem: true,
    });
    expect(response.statusCode).toBe(400);
    expect(errorCode(response)).toBe('VALIDATION_ERROR');
    await testApp.close();
  });

  it('refuses to create a role with permissions the acting admin does not hold', async () => {
    const testApp = await rolesApp();
    const limited = await loginAsAdmin(database.client, {
      permissions: ['admin-users.manage', 'games.view'],
    });
    const response = await send(testApp, limited, 'POST', '/v1/admin/roles', {
      name: 'Sneaky',
      permissions: ['games.view', 'settings.manage'],
    });
    expect(response.statusCode).toBe(403);
    await testApp.close();
  });

  it('changing a role’s permissions reaches its holders’ open sessions at once', async () => {
    const testApp = await rolesApp();
    const actor = await superAdmin();
    const role = await createRole(database.client, { permissions: ['games.view'] });
    const holder = await createAdminUser(database.client, { roleKeys: [role.key] });
    const session = await createAdminSession(database.client, holder.id);
    const permissionsOfHolder = async () =>
      dataOf(AdminCurrentSessionSchema).parse(
        (
          await testApp.app.inject({
            url: '/v1/admin/auth/session',
            cookies: { [ADMIN_COOKIE]: session.token },
          })
        ).json(),
      ).data.permissions;
    expect(await permissionsOfHolder()).toEqual(['games.view']);

    const before = await roleByKey(role.key);
    const updated = await send(testApp, actor, 'PATCH', `/v1/admin/roles/${role.id}`, {
      permissions: ['games.view', 'games.edit'],
      updatedAt: before.updatedAt.toISOString(),
    });
    expect(updated.statusCode).toBe(200);
    expect((await permissionsOfHolder()).sort()).toEqual(['games.edit', 'games.view']);

    const stale = await send(testApp, actor, 'PATCH', `/v1/admin/roles/${role.id}`, {
      name: 'Too late',
      updatedAt: before.updatedAt.toISOString(),
    });
    expect(errorCode(stale)).toBe('STALE_UPDATE');
    await testApp.close();
  });

  it('keeps the Super Admin role unchangeable and built-in roles undeletable', async () => {
    const testApp = await rolesApp();
    const actor = await superAdmin();
    const superAdminRole = await roleByKey(SUPER_ADMIN_ROLE_KEY);
    const change = await send(testApp, actor, 'PATCH', `/v1/admin/roles/${superAdminRole.id}`, {
      permissions: ['games.view'],
      updatedAt: superAdminRole.updatedAt.toISOString(),
    });
    expect(change.statusCode).toBe(422);
    expect(errorCode(change)).toBe('SYSTEM_ROLE');

    const seoRole = await roleByKey('seo-manager');
    const remove = await send(testApp, actor, 'DELETE', `/v1/admin/roles/${seoRole.id}`);
    expect(remove.statusCode).toBe(422);
    expect(errorCode(remove)).toBe('SYSTEM_ROLE');

    const renamed = await send(testApp, actor, 'PATCH', `/v1/admin/roles/${seoRole.id}`, {
      name: 'Search Team',
      updatedAt: seoRole.updatedAt.toISOString(),
    });
    expect(RoleBody.parse(renamed.json()).data).toMatchObject({
      key: 'seo-manager',
      name: 'Search Team',
    });
    await testApp.close();
  });

  it('deletes a custom role nobody holds, and refuses one that is held', async () => {
    const testApp = await rolesApp();
    const actor = await superAdmin();
    const held = await createRole(database.client, { permissions: ['games.view'] });
    await createAdminUser(database.client, { roleKeys: [held.key] });
    const unused = await createRole(database.client, { permissions: ['games.view'] });

    const refused = await send(testApp, actor, 'DELETE', `/v1/admin/roles/${held.id}`);
    expect(refused.statusCode).toBe(409);
    expect(errorCode(refused)).toBe('ROLE_IN_USE');

    const deleted = await send(testApp, actor, 'DELETE', `/v1/admin/roles/${unused.id}`);
    expect(deleted.statusCode).toBe(204);
    expect(await database.client.role.count({ where: { id: unused.id } })).toBe(0);
    expect(
      await database.client.auditLog.count({
        where: { action: 'roles.deleted', entityId: unused.id },
      }),
    ).toBe(1);
    await testApp.close();
  });
});
