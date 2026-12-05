/**
 * Builds the Fastify app: plugins, modules and the error handler. Used by main.ts and by tests, which
 * call it with their own config and logger. Building the app never opens a network port; `listen()`
 * (main.ts) or `inject()` (tests) finishes loading it.
 */
import type { DatabaseClient } from '@zappyo/database';
import Fastify, { LogController, type FastifyBaseLogger } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Logger } from 'pino';

import { registerErrorHandling } from './common/errors/index.js';
import type { ZappyoApp } from './common/http/app-types.js';
import { createRequestIdGenerator } from './common/http/request-id.js';
import { registerResponseHeaders } from './common/http/security-headers.js';
import { createProxyTrust } from './common/http/trusted-proxies.js';
import { registerOpenApi } from './common/openapi/openapi.js';
import type { Config } from './config/config.js';
import { healthModule } from './modules/health/index.js';

/** Everything the app uses from outside. main.ts creates them; the caller also closes them. */
export interface AppDependencies {
  config: Config;
  logger: Logger;
  database: DatabaseClient;
}

export async function buildApp({ config, logger, database }: AppDependencies): Promise<ZappyoApp> {
  const isTrustedProxy = createProxyTrust(config.server.trustedProxies);
  // Typed as Fastify's logger interface, so plugins and routes see one logger type.
  const loggerInstance: FastifyBaseLogger = logger;

  const app = Fastify({
    loggerInstance,
    genReqId: createRequestIdGenerator(isTrustedProxy),
    requestIdHeader: false,
    logController: new LogController({ requestIdLogLabel: 'requestId' }),
    // The client's address (`request.ip`) comes from X-Forwarded-For only when our own proxy sent it.
    trustProxy: (address) => isTrustedProxy(address),
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);
  registerResponseHeaders(app);
  await registerOpenApi(app, { serveUi: config.docs.enabled });

  healthModule(app, { database });

  return app;
}
