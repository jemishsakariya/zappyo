/**
 * The submissions module (kyp/backend/api-design.md, submissions; decision 0028): the developer's form,
 * email confirmation, uploads and status page; the review queue, decisions, private preview and
 * conversion to a draft game; and the worker's scan routes.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { Storage } from '@zappyo/storage';
import type { SubmissionsSettings, UploadsSettings } from '@zappyo/validation';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { IpHasher } from '../../common/crypto/index.js';
import type { EmailNotifier } from '../../common/email/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import type { PreviewTokens } from '../game-builds/index.js';
import type { DraftGames } from '../games/index.js';
import { createSubmissionFlow } from './submission-flow.js';
import { createSubmissionReviewService } from './submission-review.service.js';
import { createSubmissionScansService } from './submission-scans.service.js';
import { createSubmissionUploadsService } from './submission-uploads.service.js';
import { registerSubmissionAdminRoutes } from './submissions.admin-routes.js';
import { registerSubmissionInternalRoutes } from './submissions.internal-routes.js';
import { registerPublicSubmissionRoutes } from './submissions.routes.js';
import { createSubmissionsService } from './submissions.service.js';

export interface SubmissionsModuleDependencies {
  database: DatabaseClient;
  storage: Storage;
  jobs: JobProducer;
  audit: AuditLog;
  notifier: Pick<EmailNotifier, 'sendAfterCommit' | 'notifyStaff'>;
  hashIp: IpHasher;
  clock: Clock;
  logger: Logger;
  previewTokens: PreviewTokens;
  draftGames: DraftGames;
  readSettings: () => Promise<SubmissionsSettings>;
  readUploadsSettings: () => Promise<UploadsSettings>;
  webOrigin: string;
  adminOrigin: string;
  internalSecret: string;
  /** The first letter of new preview keys (`GAME_KEY_PREFIX`, decision 0039). */
  gameKeyPrefix?: string;
}

export function submissionsModule(
  app: ZappyoApp,
  dependencies: SubmissionsModuleDependencies,
): void {
  const { database, storage, jobs, clock, logger, readSettings } = dependencies;
  const flow = createSubmissionFlow({
    database,
    storage,
    jobs,
    notifier: dependencies.notifier,
    clock,
    logger,
    webOrigin: dependencies.webOrigin,
    adminOrigin: dependencies.adminOrigin,
    ...(dependencies.gameKeyPrefix === undefined
      ? {}
      : { gameKeyPrefix: dependencies.gameKeyPrefix }),
  });
  registerPublicSubmissionRoutes(app, {
    service: createSubmissionsService({
      database,
      flow,
      readSettings,
      notifier: dependencies.notifier,
      hashIp: dependencies.hashIp,
      clock,
      webOrigin: dependencies.webOrigin,
    }),
    uploads: createSubmissionUploadsService({
      database,
      storage,
      clock,
      logger,
      readSettings,
      readUploadsSettings: dependencies.readUploadsSettings,
    }),
  });
  registerSubmissionAdminRoutes(app, {
    service: createSubmissionReviewService({
      database,
      storage,
      publicUrls: storage.publicUrls,
      jobs,
      audit: dependencies.audit,
      clock,
      logger,
      flow,
      previewTokens: dependencies.previewTokens,
      draftGames: dependencies.draftGames,
      readSettings,
      webOrigin: dependencies.webOrigin,
    }),
  });
  registerSubmissionInternalRoutes(app, {
    service: createSubmissionScansService({ database, flow, jobs, clock, logger }),
    internalSecret: dependencies.internalSecret,
  });
}
