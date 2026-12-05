/**
 * Settings routes for the admin panel, `/v1/admin/settings…` (kyp/backend/api-design.md, settings). Every
 * route needs `settings.manage`.
 */
import {
  dataOf,
  SaveSettingsBodySchema,
  SettingsGroupParamsSchema,
  SettingsGroupSchema,
} from '@zappyo/validation';
import { z } from 'zod';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { SettingsService } from './settings.service.js';

const TAGS = ['settings'];

export function registerSettingsAdminRoutes(
  app: ZappyoApp,
  { service }: { service: SettingsService },
): void {
  app.get('/v1/admin/settings', {
    config: { permission: 'settings.manage' },
    schema: {
      summary: 'Every settings group (a short, fixed list: not paginated). Secrets show only isSet',
      tags: TAGS,
      response: { 200: dataOf(z.array(SettingsGroupSchema)) },
    },
    handler: async () => ({ data: await service.listGroups() }),
  });

  app.get('/v1/admin/settings/:group', {
    config: { permission: 'settings.manage' },
    schema: {
      summary: 'One settings group. Secrets show only isSet',
      tags: TAGS,
      params: SettingsGroupParamsSchema,
      response: { 200: dataOf(SettingsGroupSchema) },
    },
    handler: async (request) => ({ data: await service.getGroup(request.params.group) }),
  });

  app.put('/v1/admin/settings/:group', {
    config: { permission: 'settings.manage' },
    schema: {
      summary: "Save one settings group, checked with that group's schema",
      tags: TAGS,
      params: SettingsGroupParamsSchema,
      body: SaveSettingsBodySchema,
      response: { 200: dataOf(SettingsGroupSchema) },
    },
    handler: async (request) => ({
      data: await service.saveGroup(
        requireAdminSession(request),
        request.params.group,
        request.body,
        requestContextOf(request),
      ),
    }),
  });
}
