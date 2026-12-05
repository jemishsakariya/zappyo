/** `GET /v1/settings`: the public settings the website needs (kyp/backend/api-design.md, settings). */
import { dataOf, PublicSettingsSchema } from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { SettingsService } from './settings.service.js';

export function registerPublicSettingsRoutes(
  app: ZappyoApp,
  { service }: { service: SettingsService },
): void {
  app.get('/v1/settings', {
    schema: {
      summary: 'Public settings: site name, branding, default theme, maintenance mode',
      tags: ['settings'],
      response: { 200: dataOf(PublicSettingsSchema) },
    },
    handler: async (_request, reply) => {
      const settings = await service.publicSettings();
      return reply.header('cache-control', 'public, max-age=300').send({ data: settings });
    },
  });
}
