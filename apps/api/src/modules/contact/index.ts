/**
 * The contact module: the public contact form and the admin contact inbox (kyp/backend/api-design.md,
 * contact; P6-BE-13).
 */
import type { DatabaseClient } from '@zappyo/database';
import type { ContactSettings } from '@zappyo/validation';

import type { IpHasher } from '../../common/crypto/index.js';
import type { EmailNotifier } from '../../common/email/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import { registerContactAdminRoutes } from './contact.admin-routes.js';
import { createContactRepository, type ContactRepository } from './contact.repository.js';
import { registerPublicContactRoutes } from './contact.routes.js';
import { createContactService } from './contact.service.js';

export interface ContactModuleDependencies {
  database: DatabaseClient;
  readContactSettings: () => Promise<ContactSettings>;
  notifier: Pick<EmailNotifier, 'notifyStaff'>;
  hashIp: IpHasher;
  clock: Clock;
  adminOrigin: string;
}

/** What other modules may use: the open count, for the inbox counts. */
export interface ContactModule {
  countOpen: () => Promise<number>;
}

export function contactModule(
  app: ZappyoApp,
  dependencies: ContactModuleDependencies,
): ContactModule {
  const repository: ContactRepository = createContactRepository(dependencies.database);
  const service = createContactService({ ...dependencies, repository });
  registerPublicContactRoutes(app, { service });
  registerContactAdminRoutes(app, { service });
  return { countOpen: () => repository.countOpen(dependencies.database) };
}
