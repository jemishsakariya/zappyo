/**
 * The System screens' routes, `/v1/admin/system/…` (kyp/backend/api-design.md, system; P7-BE-08). All
 * read-only: queues, jobs and failed builds need `games.view`; storage usage needs `settings.manage`.
 * Retrying a failed build is the build's own `POST …/builds/{buildId}/retry`.
 */
import {
  dataOf,
  FailedBuildSchema,
  listOf,
  ListFailedBuildsQuerySchema,
  ListSystemJobsQuerySchema,
  SystemJobSchema,
  SystemQueuesSchema,
  SystemStorageUsageSchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { SystemService } from './system.service.js';

const TAGS = ['system'];

export function registerSystemAdminRoutes(
  app: ZappyoApp,
  { service }: { service: SystemService },
): void {
  app.get('/v1/admin/system/queues', {
    config: { permission: 'games.view' },
    schema: {
      summary: 'Job counts for every queue',
      tags: TAGS,
      response: { 200: dataOf(SystemQueuesSchema) },
    },
    handler: async () => ({ data: await service.queues() }),
  });

  app.get('/v1/admin/system/jobs', {
    config: { permission: 'games.view' },
    schema: {
      summary: 'Jobs, newest first, by queue and state (never their payload)',
      tags: TAGS,
      querystring: ListSystemJobsQuerySchema,
      response: { 200: listOf(SystemJobSchema) },
    },
    handler: async (request) => service.listJobs(request.query),
  });

  app.get('/v1/admin/system/failed-builds', {
    config: { permission: 'games.view' },
    schema: {
      summary: 'Builds that failed or were rejected, with their reason',
      tags: TAGS,
      querystring: ListFailedBuildsQuerySchema,
      response: { 200: listOf(FailedBuildSchema) },
    },
    handler: async (request) => service.listFailedBuilds(request.query),
  });

  app.get('/v1/admin/system/storage-usage', {
    config: { permission: 'settings.manage' },
    schema: {
      summary: 'The last daily storage measurement, or NEVER_MEASURED',
      tags: TAGS,
      response: { 200: dataOf(SystemStorageUsageSchema) },
    },
    handler: async () => ({ data: await service.storageUsage() }),
  });
}
