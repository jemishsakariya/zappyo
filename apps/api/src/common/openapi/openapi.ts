/**
 * OpenAPI documentation, generated from the routes' Zod schemas (kyp/api-design.md section 14).
 * Swagger UI and the JSON document are served at /docs outside production only.
 */
import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';

export const DOCS_ROUTE = '/docs';

export async function registerOpenApi(
  app: FastifyInstance,
  { serveUi }: { serveUi: boolean },
): Promise<void> {
  await app.register(fastifySwagger, {
    openapi: {
      info: {
        title: 'Zappyo API',
        description:
          'The Zappyo HTTP API. Browsers reach it at /api through the website or admin host.',
        version: '1',
      },
    },
    transform: jsonSchemaTransform,
  });
  if (serveUi) {
    await app.register(fastifySwaggerUi, { routePrefix: DOCS_ROUTE });
  }
}
