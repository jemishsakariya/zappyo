/**
 * The admin-users module: admin accounts, roles and the permission list (kyp/backend/api-design.md,
 * admin-users). It ends or refreshes sessions through the admin-auth module's session service.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { EmailOutbox } from '../../common/email/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdminSessionService } from '../admin-auth/index.js';
import { registerAdminUsersRoutes } from './admin-users.admin-routes.js';
import { createAdminUsersRepository } from './admin-users.repository.js';
import { createAdminUsersService } from './admin-users.service.js';
import { registerRolesRoutes } from './roles.admin-routes.js';
import { createRolesRepository } from './roles.repository.js';
import { createRolesService } from './roles.service.js';

export interface AdminUsersModuleDependencies {
  database: DatabaseClient;
  sessions: AdminSessionService;
  audit: AuditLog;
  emailOutbox: EmailOutbox;
  logger: Logger;
  /** The admin panel origin: invite links point there. */
  adminOrigin: string;
  clock: Clock;
}

export function adminUsersModule(
  app: ZappyoApp,
  {
    database,
    sessions,
    audit,
    emailOutbox,
    logger,
    adminOrigin,
    clock,
  }: AdminUsersModuleDependencies,
): void {
  const repository = createAdminUsersRepository(database);
  const roles = createRolesRepository(database);
  registerAdminUsersRoutes(app, {
    service: createAdminUsersService({
      database,
      repository,
      roles,
      sessions,
      audit,
      emailOutbox,
      logger,
      adminOrigin,
      clock,
    }),
  });
  registerRolesRoutes(app, {
    service: createRolesService({ database, repository: roles, sessions, audit, clock }),
  });
}
