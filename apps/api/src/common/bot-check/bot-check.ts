/**
 * The bot check of public forms (decision 0029). A route turns it on with one line,
 * `config: { botCheck: true }`; the token comes in the body as `botCheckToken`.
 *
 * It fails closed: no token or a refused token is `403 BOT_CHECK_FAILED`; Cloudflare not answering (3
 * seconds), or refusing our secret, is `503 BOT_CHECK_UNAVAILABLE`. The test mode never calls Cloudflare and
 * accepts only Turnstile's published dummy token; the config refuses it in production.
 *
 * The check runs after the body passed its schema (a form with a mistake keeps its single-use token) and
 * after the idempotency replay (a retried request whose first answer is kept is not checked again).
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Logger } from 'pino';
import { z } from 'zod';

import type { BotCheckConfig } from '../../config/config.js';
import { ForbiddenError, ServiceUnavailableError } from '../errors/index.js';
import { verifyTurnstileToken } from './turnstile.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Check the body's `botCheckToken` before the handler runs (decision 0029). */
    botCheck?: true;
  }
}

/** The token Turnstile's test site keys give, and the only one the test mode accepts. */
export const BOT_CHECK_TEST_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

export interface BotChecker {
  /** Resolves when the token passes; throws `403 BOT_CHECK_FAILED` or `503 BOT_CHECK_UNAVAILABLE`. */
  verify(token: string | undefined, remoteIp: string): Promise<void>;
}

export interface BotCheckerDependencies {
  config: BotCheckConfig;
  logger: Logger;
  /** Tests only: replaces the network call to Cloudflare. */
  fetch?: typeof fetch;
}

function failed(): ForbiddenError {
  return new ForbiddenError(
    'BOT_CHECK_FAILED',
    'We could not confirm that you are a person. Complete the check and send the form again.',
  );
}

export function createBotChecker({
  config,
  logger,
  fetch: fetchFunction,
}: BotCheckerDependencies): BotChecker {
  return {
    async verify(token, remoteIp) {
      if (token === undefined || token === '') {
        throw failed();
      }
      if (config.mode === 'test') {
        if (token !== BOT_CHECK_TEST_TOKEN) {
          throw failed();
        }
        return;
      }
      const verdict = await verifyTurnstileToken({
        secretKey: config.secretKey,
        token,
        remoteIp,
        ...(fetchFunction === undefined ? {} : { fetch: fetchFunction }),
      });
      if (verdict.outcome === 'pass') {
        return;
      }
      if (verdict.outcome === 'fail') {
        logger.info({ errorCodes: verdict.errorCodes }, 'bot check refused a token');
        throw failed();
      }
      logger.error({ reason: verdict.reason }, 'bot check could not reach Turnstile');
      throw new ServiceUnavailableError(
        'BOT_CHECK_UNAVAILABLE',
        'The check that keeps bots out is not answering. Please try again in a minute.',
        { retryAfterSeconds: 60 },
      );
    },
  };
}

const BodyWithTokenSchema = z.object({ botCheckToken: z.string().optional() });

function tokenOf(request: FastifyRequest): string | undefined {
  const body = BodyWithTokenSchema.safeParse(request.body);
  return body.success ? body.data.botCheckToken : undefined;
}

/** Register after the idempotency hook, so a replayed answer is not checked again. */
export function registerBotCheck(app: FastifyInstance, checker: BotChecker): void {
  app.addHook('preHandler', async (request) => {
    if (request.routeOptions.config.botCheck !== true) {
      return;
    }
    await checker.verify(tokenOf(request), request.ip);
  });
}
