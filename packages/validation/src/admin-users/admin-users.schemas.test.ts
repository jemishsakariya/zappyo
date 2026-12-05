import { describe, expect, it } from 'vitest';

import {
  CreateAdminUserBodySchema,
  CreateRoleBodySchema,
  ListAdminUsersQuerySchema,
  UpdateAdminUserBodySchema,
  UpdateRoleBodySchema,
} from './admin-users.schemas.js';

const ROLE_ID = '0190f0f0-0000-7000-8000-000000000001';
const LOADED_AT = '2026-12-05T10:00:00.000Z';

describe('admin user bodies', () => {
  it('accepts an invite and lowercases the email', () => {
    expect(
      CreateAdminUserBodySchema.parse({
        email: ' Ana@Zappyo.TEST ',
        displayName: ' Ana ',
        roleIds: [ROLE_ID],
      }),
    ).toEqual({ email: 'ana@zappyo.test', displayName: 'Ana', roleIds: [ROLE_ID] });
  });

  it('needs at least one role and a real id', () => {
    expect(
      CreateAdminUserBodySchema.safeParse({ email: 'a@zappyo.test', displayName: 'A', roleIds: [] })
        .success,
    ).toBe(false);
    expect(
      CreateAdminUserBodySchema.safeParse({
        email: 'a@zappyo.test',
        displayName: 'A',
        roleIds: ['not-an-id'],
      }).success,
    ).toBe(false);
  });

  it('needs the loaded updatedAt and at least one change', () => {
    expect(UpdateAdminUserBodySchema.safeParse({ displayName: 'B' }).success).toBe(false);
    expect(UpdateAdminUserBodySchema.safeParse({ updatedAt: LOADED_AT }).success).toBe(false);
    expect(
      UpdateAdminUserBodySchema.safeParse({ isActive: false, updatedAt: LOADED_AT }).success,
    ).toBe(true);
  });

  it('reads the list filters from the query string', () => {
    expect(ListAdminUsersQuerySchema.parse({ page: '2', status: 'disabled', q: ' ana ' })).toEqual({
      page: 2,
      pageSize: 24,
      status: 'disabled',
      q: 'ana',
    });
    expect(ListAdminUsersQuerySchema.safeParse({ status: 'deleted' }).success).toBe(false);
  });
});

describe('role bodies', () => {
  it('accepts known permissions only, once each', () => {
    expect(
      CreateRoleBodySchema.parse({ name: 'Editors', permissions: ['games.view', 'games.view'] }),
    ).toEqual({ name: 'Editors', description: '', permissions: ['games.view'] });
    expect(
      CreateRoleBodySchema.safeParse({ name: 'Editors', permissions: ['games.fly'] }).success,
    ).toBe(false);
  });

  it('needs the loaded updatedAt and at least one change', () => {
    expect(UpdateRoleBodySchema.safeParse({ updatedAt: LOADED_AT }).success).toBe(false);
    expect(UpdateRoleBodySchema.safeParse({ name: 'Writers', updatedAt: LOADED_AT }).success).toBe(
      true,
    );
  });
});
