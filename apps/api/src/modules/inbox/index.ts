/** The inbox counts: what waits for staff across the submission, contact and game report inboxes. */
import type { ZappyoApp } from '../../common/http/app-types.js';
import { registerInboxAdminRoutes } from './inbox.admin-routes.js';
import { createInboxService, type InboxServiceDependencies } from './inbox.service.js';

export type InboxModuleDependencies = InboxServiceDependencies;

export function inboxModule(app: ZappyoApp, dependencies: InboxModuleDependencies): void {
  registerInboxAdminRoutes(app, { service: createInboxService(dependencies) });
}
