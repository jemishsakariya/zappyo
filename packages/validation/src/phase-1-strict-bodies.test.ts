/**
 * Request bodies are strict (kyp/backend/security.md section 1): an unknown key is a `400`, never dropped
 * in silence. Each Phase 1 body gets a valid example and the same example with one extra key.
 */
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  AdminLoginBodySchema,
  ChangePasswordBodySchema,
  DisableTwoFactorBodySchema,
  ForgotPasswordBodySchema,
  RegenerateRecoveryCodesBodySchema,
  ResetPasswordBodySchema,
  TotpConfirmBodySchema,
  TotpVerifyBodySchema,
  UpdateMyProfileBodySchema,
} from './admin-auth/admin-auth.schemas.js';
import {
  CreateAdminUserBodySchema,
  CreateRoleBodySchema,
  UpdateAdminUserBodySchema,
  UpdateRoleBodySchema,
} from './admin-users/admin-users.schemas.js';
import { SaveSettingsBodySchema } from './settings/settings.schemas.js';

const ROLE_ID = '0190f0f0-0000-7000-8000-000000000001';
const LOADED_AT = '2026-12-05T10:00:00.000Z';
const PASSWORD = 'a long enough passphrase 42';

const BODIES: Array<{ name: string; schema: z.ZodType; valid: Record<string, unknown> }> = [
  { name: 'login', schema: AdminLoginBodySchema, valid: { email: 'a@zappyo.test', password: 'x' } },
  { name: 'profile', schema: UpdateMyProfileBodySchema, valid: { displayName: 'Ana' } },
  { name: 'TOTP confirm', schema: TotpConfirmBodySchema, valid: { code: '123456' } },
  { name: 'TOTP verify', schema: TotpVerifyBodySchema, valid: { code: '123456' } },
  { name: 'disable two-factor', schema: DisableTwoFactorBodySchema, valid: { password: PASSWORD } },
  {
    name: 'new recovery codes',
    schema: RegenerateRecoveryCodesBodySchema,
    valid: { password: PASSWORD },
  },
  { name: 'forgot password', schema: ForgotPasswordBodySchema, valid: { email: 'a@zappyo.test' } },
  {
    name: 'reset password',
    schema: ResetPasswordBodySchema,
    valid: { token: 't'.repeat(43), password: PASSWORD },
  },
  {
    name: 'change password',
    schema: ChangePasswordBodySchema,
    valid: { currentPassword: 'old', newPassword: PASSWORD },
  },
  {
    name: 'invite admin',
    schema: CreateAdminUserBodySchema,
    valid: { email: 'b@zappyo.test', displayName: 'Bo', roleIds: [ROLE_ID] },
  },
  {
    name: 'edit admin',
    schema: UpdateAdminUserBodySchema,
    valid: { isActive: false, updatedAt: LOADED_AT },
  },
  {
    name: 'create role',
    schema: CreateRoleBodySchema,
    valid: { name: 'Editors', permissions: [] },
  },
  {
    name: 'edit role',
    schema: UpdateRoleBodySchema,
    valid: { name: 'Editors', updatedAt: LOADED_AT },
  },
  { name: 'save settings', schema: SaveSettingsBodySchema, valid: { values: {}, updatedAt: null } },
];

describe('Phase 1 request bodies', () => {
  it.each(BODIES)('$name accepts its example and refuses an extra key', ({ schema, valid }) => {
    expect(schema.safeParse(valid).error?.issues ?? []).toEqual([]);
    expect(schema.safeParse({ ...valid, isSuperAdmin: true }).success).toBe(false);
  });
});
