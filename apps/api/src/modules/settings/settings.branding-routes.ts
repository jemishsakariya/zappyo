/**
 * The admin branding settings routes, `/v1/admin/branding/settings` (kyp/backend/api-design.md, settings).
 * Both need `settings.manage`. They carry each image as a media id, never its storage key (decision 0026).
 */
import {
  AdminBrandingSettingsSchema,
  dataOf,
  SaveAdminBrandingSettingsBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { BrandingSettingsService } from './settings.branding.js';

const TAGS = ['settings'];

export function registerBrandingSettingsRoutes(
  app: ZappyoApp,
  { service }: { service: BrandingSettingsService },
): void {
  app.get('/v1/admin/branding/settings', {
    config: { permission: 'settings.manage' },
    schema: {
      summary: 'The branding settings: logo, icon and favicon as media library images',
      tags: TAGS,
      response: { 200: dataOf(AdminBrandingSettingsSchema) },
    },
    handler: async () => ({ data: await service.getSettings() }),
  });

  app.put('/v1/admin/branding/settings', {
    config: { permission: 'settings.manage' },
    schema: {
      summary: 'Save the branding settings, each image chosen by its media id',
      tags: TAGS,
      body: SaveAdminBrandingSettingsBodySchema,
      response: { 200: dataOf(AdminBrandingSettingsSchema) },
    },
    handler: async (request) => ({
      data: await service.saveSettings(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      ),
    }),
  });
}
