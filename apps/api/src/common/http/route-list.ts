/**
 * Keeps a list of every route the app registers, with its schemas and config, so tests can walk all of
 * them: the route-to-document comparison and the generic public-field check (P8-BE-01). Fastify has no
 * public route list of its own; `printRoutes()` is text for people.
 */
import type { FastifyInstance, FastifySchema } from 'fastify';

/** One registered route, one entry per method. The `HEAD` routes Fastify adds for `GET` are left out. */
export interface RegisteredRoute {
  method: string;
  url: string;
  /** The route's schemas as written in the route file (Zod schemas, before the OpenAPI transform). */
  schema: FastifySchema | undefined;
  /** The route's named rate-limit bucket, when it has one on top of the global bucket. */
  rateLimit: string | undefined;
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Every route registered so far (P8-BE-01). */
    registeredRoutes: readonly RegisteredRoute[];
  }
}

/** Register first, before any plugin or module adds a route. */
export function registerRouteList(app: FastifyInstance): void {
  const routes: RegisteredRoute[] = [];
  app.decorate('registeredRoutes', routes);
  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) {
      // Fastify adds a HEAD route for every GET route on its own (`exposeHeadRoutes`); the API declares none.
      if (method === 'HEAD') {
        continue;
      }
      routes.push({
        method,
        url: route.url,
        schema: route.schema,
        rateLimit: route.config?.rateLimit,
      });
    }
  });
}
