/**
 * Contracts of the admin account and role routes: `/v1/admin/admin-users…`, `/v1/admin/roles…` and
 * `/v1/admin/permissions` (kyp/backend/api-design.md, admin-users).
 */
import { z } from 'zod';

import { EmailSchema } from '../common/email.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { PermissionKeySchema } from '../permissions/permissions.js';

/** The longest list of roles one admin may hold, and of roles in one request. */
const MAX_ROLES_PER_ADMIN = 20;

const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(100, 'Use at most 100 characters.');

/**
 * The `updatedAt` the form loaded. When the record changed since, the API answers `409 STALE_UPDATE`
 * (kyp/api-design.md, concurrent edits).
 */
const LoadedUpdatedAtSchema = z.iso.datetime();

// ── Admin accounts ────────────────────────────────────────────────────────────────────────────────────

export const AdminRoleRefSchema = z.object({ id: IdSchema, key: z.string(), name: z.string() });

/**
 * `INVITED`: has not set a password yet. `ACTIVE`: can sign in. `DISABLED`: cannot sign in.
 */
export const AdminUserStatusSchema = z.enum(['INVITED', 'ACTIVE', 'DISABLED']);

export const AdminUserSchema = z.object({
  id: IdSchema,
  email: z.string(),
  displayName: z.string(),
  status: AdminUserStatusSchema,
  isActive: z.boolean(),
  isTwoFactorEnrolled: z.boolean(),
  /** Set while the account is locked after too many wrong passwords or codes. */
  lockedUntil: z.iso.datetime().nullable(),
  lastLoginAt: z.iso.datetime().nullable(),
  roles: z.array(AdminRoleRefSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const ListAdminUsersQuerySchema = PaginationQuerySchema.extend({
  /** Part of the email or name. */
  q: z.string().trim().min(1).max(100).optional(),
  status: z.enum(['active', 'disabled']).optional(),
});

export const AdminUserParamsSchema = z.object({ adminUserId: IdSchema });

const RoleIdsSchema = z
  .array(IdSchema)
  .min(1, 'Choose at least one role.')
  .max(MAX_ROLES_PER_ADMIN, `Choose at most ${MAX_ROLES_PER_ADMIN} roles.`);

/** `POST /v1/admin/admin-users`: creates the account and sends the invite link. */
export const CreateAdminUserBodySchema = z.object({
  email: EmailSchema,
  displayName: DisplayNameSchema,
  roleIds: RoleIdsSchema,
});

export const UpdateAdminUserBodySchema = z
  .object({
    displayName: DisplayNameSchema.optional(),
    roleIds: RoleIdsSchema.optional(),
    isActive: z.boolean().optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(
    (body) =>
      body.displayName !== undefined || body.roleIds !== undefined || body.isActive !== undefined,
    { message: 'Change at least one field.' },
  );

// ── Roles and permissions ─────────────────────────────────────────────────────────────────────────────

export const RoleSchema = z.object({
  id: IdSchema,
  key: z.string(),
  name: z.string(),
  description: z.string(),
  /** Built-in roles cannot be deleted; the Super Admin role cannot be changed at all. */
  isSystem: z.boolean(),
  permissions: z.array(PermissionKeySchema),
  /** How many admins hold the role. */
  adminCount: z.number().int().min(0),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const RoleParamsSchema = z.object({ roleId: IdSchema });

const RoleNameSchema = z
  .string()
  .trim()
  .min(2, 'Use at least 2 characters.')
  .max(60, 'Use at most 60 characters.');
const RoleDescriptionSchema = z.string().trim().max(300, 'Use at most 300 characters.');
const RolePermissionsSchema = z.array(PermissionKeySchema).transform((keys) => [...new Set(keys)]);

export const CreateRoleBodySchema = z.object({
  name: RoleNameSchema,
  description: RoleDescriptionSchema.default(''),
  permissions: RolePermissionsSchema,
});

export const UpdateRoleBodySchema = z
  .object({
    name: RoleNameSchema.optional(),
    description: RoleDescriptionSchema.optional(),
    permissions: RolePermissionsSchema.optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(
    (body) =>
      body.name !== undefined || body.description !== undefined || body.permissions !== undefined,
    { message: 'Change at least one field.' },
  );

/** One entry of `GET /v1/admin/permissions`. */
export const PermissionInfoSchema = z.object({
  key: PermissionKeySchema,
  group: z.string(),
  description: z.string(),
});

export type AdminRoleRef = z.infer<typeof AdminRoleRefSchema>;
export type AdminUserStatus = z.infer<typeof AdminUserStatusSchema>;
export type AdminUser = z.infer<typeof AdminUserSchema>;
export type ListAdminUsersQuery = z.infer<typeof ListAdminUsersQuerySchema>;
export type CreateAdminUserBody = z.infer<typeof CreateAdminUserBodySchema>;
export type UpdateAdminUserBody = z.infer<typeof UpdateAdminUserBodySchema>;
export type Role = z.infer<typeof RoleSchema>;
export type CreateRoleBody = z.infer<typeof CreateRoleBodySchema>;
export type UpdateRoleBody = z.infer<typeof UpdateRoleBodySchema>;
export type PermissionInfo = z.infer<typeof PermissionInfoSchema>;
