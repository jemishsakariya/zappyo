/**
 * Navigation routes for the admin panel, `/v1/admin/navigation/menus…` (kyp/backend/api-design.md,
 * navigation). HTTP only: the rules are in the service. Every route needs `navigation.manage`.
 */
import {
  AdminNavigationMenuSchema,
  CreateNavigationMenuBodySchema,
  dataOf,
  NavigationLinkTargetsSchema,
  NavigationMenuParamsSchema,
  ReplaceNavigationItemsBodySchema,
  UpdateNavigationMenuBodySchema,
} from '@zappyo/validation';
import { z } from 'zod';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { NavigationService } from './navigation.service.js';

const TAGS = ['navigation'];
const PERMISSION = { permission: 'navigation.manage' } as const;

export function registerNavigationAdminRoutes(
  app: ZappyoApp,
  { service }: { service: NavigationService },
): void {
  app.get('/v1/admin/navigation/menus', {
    config: PERMISSION,
    schema: {
      summary: 'Every menu with its items, by location and in order',
      tags: TAGS,
      response: { 200: z.object({ data: z.array(AdminNavigationMenuSchema) }) },
    },
    handler: async () => ({ data: await service.list() }),
  });

  app.get('/v1/admin/navigation/link-targets', {
    config: PERMISSION,
    schema: {
      summary: 'The categories, pages and collections a menu item may point at, by name',
      tags: TAGS,
      response: { 200: dataOf(NavigationLinkTargetsSchema) },
    },
    handler: async () => ({ data: await service.linkTargets() }),
  });

  app.post('/v1/admin/navigation/menus', {
    config: PERMISSION,
    schema: {
      summary: 'Create a menu (for example a new footer section)',
      tags: TAGS,
      body: CreateNavigationMenuBodySchema,
      response: { 201: dataOf(AdminNavigationMenuSchema) },
    },
    handler: async (request, reply) => {
      const menu = await service.createMenu(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: menu });
    },
  });

  app.patch('/v1/admin/navigation/menus/:menuId', {
    config: PERMISSION,
    schema: {
      summary: 'Rename a menu, show or hide it, or change its place',
      tags: TAGS,
      params: NavigationMenuParamsSchema,
      body: UpdateNavigationMenuBodySchema,
      response: { 200: dataOf(AdminNavigationMenuSchema) },
    },
    handler: async (request) => ({
      data: await service.updateMenu(
        requireAdminSession(request),
        request.params.menuId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/navigation/menus/:menuId', {
    config: PERMISSION,
    schema: {
      summary: 'Delete a menu with its items',
      tags: TAGS,
      params: NavigationMenuParamsSchema,
    },
    handler: async (request, reply) => {
      await service.deleteMenu(
        requireAdminSession(request),
        request.params.menuId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  app.put('/v1/admin/navigation/menus/:menuId/items', {
    config: PERMISSION,
    schema: {
      summary: "Replace a menu's items with this ordered list",
      tags: TAGS,
      params: NavigationMenuParamsSchema,
      body: ReplaceNavigationItemsBodySchema,
      response: { 200: dataOf(AdminNavigationMenuSchema) },
    },
    handler: async (request) => ({
      data: await service.replaceItems(
        requireAdminSession(request),
        request.params.menuId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });
}
