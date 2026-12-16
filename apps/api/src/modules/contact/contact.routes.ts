/**
 * The public contact routes (kyp/backend/api-design.md, contact): the form's inquiry types and sending a
 * message. Sending has its own rate limit, the bot check and an `Idempotency-Key` (decision 0028 section 4).
 */
import {
  ContactConfigSchema,
  ContactMessageSentSchema,
  CreateContactMessageBodySchema,
  dataOf,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { ContactService } from './contact.service.js';

const TAGS = ['contact'];

export function registerPublicContactRoutes(
  app: ZappyoApp,
  { service }: { service: ContactService },
): void {
  app.get('/v1/contact/config', {
    schema: {
      summary: 'The inquiry types the contact form lists',
      tags: TAGS,
      response: { 200: dataOf(ContactConfigSchema) },
    },
    handler: async (_request, reply) => {
      const config = await service.config();
      return reply.header('cache-control', 'public, max-age=300').send({ data: config });
    },
  });

  app.post('/v1/contact', {
    config: { rateLimit: 'contact', botCheck: true, idempotency: true },
    schema: {
      summary: 'Send a message to the team (needs an Idempotency-Key header and a bot-check token)',
      tags: TAGS,
      body: CreateContactMessageBodySchema,
      response: { 201: dataOf(ContactMessageSentSchema) },
    },
    handler: async (request, reply) => {
      await service.create(request.body, requestContextOf(request));
      return reply
        .code(201)
        .header('cache-control', 'no-store')
        .send({ data: { sent: true } });
    },
  });
}
