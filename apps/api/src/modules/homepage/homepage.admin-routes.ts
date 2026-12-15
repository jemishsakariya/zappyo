/**
 * Homepage section routes, `/v1/admin/homepage…` (kyp/backend/api-design.md, homepage). HTTP only: the rules
 * are in the service. Every route needs `homepage.manage`.
 */
import {
  AdminHomepageSectionListSchema,
  AdminHomepageSectionSchema,
  CreateHomepageSectionBodySchema,
  dataOf,
  HomepageSectionParamsSchema,
  HomepageSectionTypeListSchema,
  ReorderHomepageSectionsBodySchema,
  ReplaceHomepageSectionGamesBodySchema,
  UpdateHomepageSectionBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { HomepageService } from './homepage.service.js';

const TAGS = ['homepage'];
const PERMISSION = 'homepage.manage';

export function registerHomepageAdminRoutes(
  app: ZappyoApp,
  { service }: { service: HomepageService },
): void {
  app.get('/v1/admin/homepage/section-types', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'The section types the editor offers, with their default settings',
      tags: TAGS,
      response: { 200: HomepageSectionTypeListSchema },
    },
    handler: () => ({ data: service.sectionTypes() }),
  });

  app.get('/v1/admin/homepage/sections', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Every homepage section in order, with its hand-picked games',
      tags: TAGS,
      response: { 200: AdminHomepageSectionListSchema },
    },
    handler: async () => ({ data: await service.list() }),
  });

  app.post('/v1/admin/homepage/sections', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Add a section at the end of the homepage',
      tags: TAGS,
      body: CreateHomepageSectionBodySchema,
      response: { 201: dataOf(AdminHomepageSectionSchema) },
    },
    handler: async (request, reply) => {
      const section = await service.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: section });
    },
  });

  app.put('/v1/admin/homepage/sections/order', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Save the order of every section',
      tags: TAGS,
      body: ReorderHomepageSectionsBodySchema,
      response: { 200: AdminHomepageSectionListSchema },
    },
    handler: async (request) => ({
      data: await service.reorder(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.patch('/v1/admin/homepage/sections/:sectionId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change the title, type, settings or visibility of a section',
      tags: TAGS,
      params: HomepageSectionParamsSchema,
      body: UpdateHomepageSectionBodySchema,
      response: { 200: dataOf(AdminHomepageSectionSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.sectionId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.put('/v1/admin/homepage/sections/:sectionId/games', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Replace the hand-picked games of a section, in order',
      tags: TAGS,
      params: HomepageSectionParamsSchema,
      body: ReplaceHomepageSectionGamesBodySchema,
      response: { 200: dataOf(AdminHomepageSectionSchema) },
    },
    handler: async (request) => ({
      data: await service.replaceGames(
        requireAdminSession(request),
        request.params.sectionId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/homepage/sections/:sectionId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Delete a section',
      tags: TAGS,
      params: HomepageSectionParamsSchema,
    },
    handler: async (request, reply) => {
      await service.remove(
        requireAdminSession(request),
        request.params.sectionId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });
}
