/**
 * The contact inbox, `/v1/admin/contact-submissions…` (kyp/backend/api-design.md, contact). Every route
 * needs `contact.manage`. There is no delete: a message is resolved or dismissed.
 */
import {
  AdminContactSubmissionListItemSchema,
  AdminContactSubmissionSchema,
  ContactSubmissionParamsSchema,
  dataOf,
  listOf,
  ListContactSubmissionsQuerySchema,
  UpdateInboxItemBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { ContactService } from './contact.service.js';

const TAGS = ['contact'];
const PERMISSION = 'contact.manage';

export function registerContactAdminRoutes(
  app: ZappyoApp,
  { service }: { service: ContactService },
): void {
  app.get('/v1/admin/contact-submissions', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'List contact messages (status OPEN is NEW or IN_PROGRESS)',
      tags: TAGS,
      querystring: ListContactSubmissionsQuerySchema,
      response: { 200: listOf(AdminContactSubmissionListItemSchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.get('/v1/admin/contact-submissions/:contactSubmissionId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'One contact message with its notes and history',
      tags: TAGS,
      params: ContactSubmissionParamsSchema,
      response: { 200: dataOf(AdminContactSubmissionSchema) },
    },
    handler: async (request) => ({
      data: await service.get(request.params.contactSubmissionId),
    }),
  });

  app.patch('/v1/admin/contact-submissions/:contactSubmissionId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change the status, priority or resolution of a message, or add a note',
      tags: TAGS,
      params: ContactSubmissionParamsSchema,
      body: UpdateInboxItemBodySchema,
      response: { 200: dataOf(AdminContactSubmissionSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.contactSubmissionId,
        request.body,
      ),
    }),
  });
}
