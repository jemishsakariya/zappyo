/**
 * FAQ routes for the admin panel, `/v1/admin/faq-groups…` and `/v1/admin/faqs/…` (kyp/backend/api-design.md,
 * faqs). HTTP only: the rules are in the service. A game or category group may be changed with `faqs.manage`
 * or the owner's edit permission (decision 0025 point 3), so the routes only ask for a session and the
 * service checks the rest.
 */
import {
  AdminFaqGroupSchema,
  CreateFaqBodySchema,
  CreateFaqGroupBodySchema,
  dataOf,
  FaqGroupParamsSchema,
  FaqParamsSchema,
  listOf,
  ListFaqGroupsQuerySchema,
  ReorderFaqsBodySchema,
  UpdateFaqBodySchema,
  UpdateFaqGroupBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { FaqsService } from './faqs.service.js';

const TAGS = ['faqs'];
/** `faqs.manage`, or `games.edit` / `categories.manage` for the groups of a game or category. */
const PERMISSION = { permission: 'authenticated' } as const;

export function registerFaqsAdminRoutes(
  app: ZappyoApp,
  { service }: { service: FaqsService },
): void {
  app.get('/v1/admin/faq-groups', {
    config: PERMISSION,
    schema: {
      summary: 'FAQ groups with their questions; filter by scope, game or category',
      tags: TAGS,
      querystring: ListFaqGroupsQuerySchema,
      response: { 200: listOf(AdminFaqGroupSchema) },
    },
    handler: async (request) => service.list(requireAdminSession(request), request.query),
  });

  app.post('/v1/admin/faq-groups', {
    config: PERMISSION,
    schema: {
      summary: 'Create a FAQ group',
      tags: TAGS,
      body: CreateFaqGroupBodySchema,
      response: { 201: dataOf(AdminFaqGroupSchema) },
    },
    handler: async (request, reply) => {
      const group = await service.createGroup(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: group });
    },
  });

  app.patch('/v1/admin/faq-groups/:groupId', {
    config: PERMISSION,
    schema: {
      summary: "Change a FAQ group's title, visibility or place",
      tags: TAGS,
      params: FaqGroupParamsSchema,
      body: UpdateFaqGroupBodySchema,
      response: { 200: dataOf(AdminFaqGroupSchema) },
    },
    handler: async (request) => ({
      data: await service.updateGroup(
        requireAdminSession(request),
        request.params.groupId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/faq-groups/:groupId', {
    config: PERMISSION,
    schema: {
      summary: 'Delete a FAQ group with its questions',
      tags: TAGS,
      params: FaqGroupParamsSchema,
    },
    handler: async (request, reply) => {
      await service.deleteGroup(
        requireAdminSession(request),
        request.params.groupId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  app.post('/v1/admin/faq-groups/:groupId/faqs', {
    config: PERMISSION,
    schema: {
      summary: 'Add a question at the end of a group; answers with the group',
      tags: TAGS,
      params: FaqGroupParamsSchema,
      body: CreateFaqBodySchema,
      response: { 201: dataOf(AdminFaqGroupSchema) },
    },
    handler: async (request, reply) => {
      const group = await service.createFaq(
        requireAdminSession(request),
        request.params.groupId,
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: group });
    },
  });

  app.put('/v1/admin/faq-groups/:groupId/faqs/order', {
    config: PERMISSION,
    schema: {
      summary: "Save the order of a group's questions; answers with the group",
      tags: TAGS,
      params: FaqGroupParamsSchema,
      body: ReorderFaqsBodySchema,
      response: { 200: dataOf(AdminFaqGroupSchema) },
    },
    handler: async (request) => ({
      data: await service.reorderFaqs(
        requireAdminSession(request),
        request.params.groupId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.patch('/v1/admin/faqs/:faqId', {
    config: PERMISSION,
    schema: {
      summary: 'Change a question, its answer or its visibility; answers with its group',
      tags: TAGS,
      params: FaqParamsSchema,
      body: UpdateFaqBodySchema,
      response: { 200: dataOf(AdminFaqGroupSchema) },
    },
    handler: async (request) => ({
      data: await service.updateFaq(
        requireAdminSession(request),
        request.params.faqId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/faqs/:faqId', {
    config: PERMISSION,
    schema: {
      summary: 'Delete a question',
      tags: TAGS,
      params: FaqParamsSchema,
    },
    handler: async (request, reply) => {
      await service.deleteFaq(
        requireAdminSession(request),
        request.params.faqId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });
}
