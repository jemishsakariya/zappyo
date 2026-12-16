/**
 * Developer routes, `/v1/admin/developers…` (kyp/backend/api-design.md, developers). Reading needs
 * `submissions.view`, editing `submissions.review`. There is no delete route (decision 0028 section 9).
 */
import {
  AdminDeveloperListItemSchema,
  AdminDeveloperSchema,
  dataOf,
  DeveloperParamsSchema,
  listOf,
  ListDevelopersQuerySchema,
  UpdateDeveloperBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { DevelopersService } from './developers.service.js';

const TAGS = ['developers'];

export function registerDevelopersAdminRoutes(
  app: ZappyoApp,
  { service }: { service: DevelopersService },
): void {
  app.get('/v1/admin/developers', {
    config: { permission: 'submissions.view' },
    schema: {
      summary: 'List developers with their submission and game counts',
      tags: TAGS,
      querystring: ListDevelopersQuerySchema,
      response: { 200: listOf(AdminDeveloperListItemSchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.get('/v1/admin/developers/:developerId', {
    config: { permission: 'submissions.view' },
    schema: {
      summary: 'One developer with their submissions and games',
      tags: TAGS,
      params: DeveloperParamsSchema,
      response: { 200: dataOf(AdminDeveloperSchema) },
    },
    handler: async (request) => ({ data: await service.get(request.params.developerId) }),
  });

  app.patch('/v1/admin/developers/:developerId', {
    config: { permission: 'submissions.review' },
    schema: {
      summary: 'Change a developer’s details or internal notes (not the email)',
      tags: TAGS,
      params: DeveloperParamsSchema,
      body: UpdateDeveloperBodySchema,
      response: { 200: dataOf(AdminDeveloperSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.developerId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });
}
