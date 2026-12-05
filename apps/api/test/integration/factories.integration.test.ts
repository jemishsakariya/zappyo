import { describe, expect, it } from 'vitest';

import { verifyPassword } from '#src/common/crypto/index.js';
import { createAdminUser, createRole, TEST_ADMIN_PASSWORD } from '#test/helpers/factories/index.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

const database = useTestDatabase();

describe('test-data factories', () => {
  it('createRole makes a custom role with exactly the given permissions', async () => {
    const role = await createRole(database.client, { permissions: ['games.view', 'games.edit'] });

    const links = await database.client.rolePermission.findMany({
      where: { roleId: role.id },
      select: { permission: { select: { key: true } } },
    });
    expect(links.map((link) => link.permission.key).toSorted()).toEqual([
      'games.edit',
      'games.view',
    ]);
  });

  it('createAdminUser makes an active admin whose password verifies, with a role for the permissions', async () => {
    const admin = await createAdminUser(database.client, {
      email: 'Mixed.Case@Example.com',
      permissions: ['games.view'],
    });

    const row = await database.client.adminUser.findUniqueOrThrow({
      where: { id: admin.id },
      include: {
        roles: {
          include: { role: { include: { permissions: { include: { permission: true } } } } },
        },
      },
    });
    expect(row.email).toBe('mixed.case@example.com');
    expect(row.isActive).toBe(true);
    await expect(
      verifyPassword(row.passwordHash ?? '', TEST_ADMIN_PASSWORD),
    ).resolves.toMatchObject({
      valid: true,
    });
    expect(
      row.roles.flatMap((link) => link.role.permissions.map((entry) => entry.permission.key)),
    ).toEqual(['games.view']);
  });

  it('createAdminUser can give built-in roles and make an invited admin without a password', async () => {
    const admin = await createAdminUser(database.client, {
      roleKeys: ['super-admin'],
      password: null,
    });

    const row = await database.client.adminUser.findUniqueOrThrow({
      where: { id: admin.id },
      include: { roles: { include: { role: true } } },
    });
    expect(row.passwordHash).toBeNull();
    expect(row.roles.map((link) => link.role.key)).toEqual(['super-admin']);
  });
});
