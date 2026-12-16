/**
 * The public navigation route, `GET /v1/navigation` (kyp/backend/api-design.md, navigation): every visible
 * menu in one answer, with each link's current path.
 */
import { dataOf, PublicNavigationSchema } from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { NavigationService } from './navigation.service.js';

/** Public single resources (kyp/backend/caching.md section 8). */
const PUBLIC_CACHE_CONTROL = 'public, max-age=60';

export function registerPublicNavigationRoutes(
  app: ZappyoApp,
  { service }: { service: Pick<NavigationService, 'publicNavigation'> },
): void {
  app.get('/v1/navigation', {
    schema: {
      summary: 'The header, sidebar, footer and social menus as the website draws them',
      tags: ['navigation'],
      response: { 200: dataOf(PublicNavigationSchema) },
    },
    handler: async (_request, reply) => {
      const navigation = await service.publicNavigation();
      return reply.header('cache-control', PUBLIC_CACHE_CONTROL).send({ data: navigation });
    },
  });
}
