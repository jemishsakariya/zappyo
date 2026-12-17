/** The inbox counts: what waits for staff across the submission, contact and game report inboxes. */
import type { ZappyoApp } from '../../common/http/app-types.js';
import { registerInboxAdminRoutes } from './inbox.admin-routes.js';
import {
  countSubmissionsPendingReview,
  createInboxService,
  type InboxServiceDependencies,
} from './inbox.service.js';

export type InboxModuleDependencies = InboxServiceDependencies;

/** What other modules use: the count of submissions waiting for a review (the dashboard's). */
export interface InboxModule {
  countSubmissionsPendingReview: () => Promise<number>;
}

export function inboxModule(app: ZappyoApp, dependencies: InboxModuleDependencies): InboxModule {
  registerInboxAdminRoutes(app, { service: createInboxService(dependencies) });
  return {
    countSubmissionsPendingReview: async () => countSubmissionsPendingReview(dependencies.database),
  };
}
