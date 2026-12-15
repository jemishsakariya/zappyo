/**
 * The player's own account, `PATCH` and `DELETE /v1/auth/account` (kyp/backend/api-design.md, player-auth;
 * decision BE-0024). HTTP only: the rules are in the account service.
 */
import {
  dataOf,
  DeletePlayerAccountBodySchema,
  PlayerSchema,
  UpdatePlayerAccountBodySchema,
} from '@zappyo/validation';

import { requirePlayerSession } from '../../common/auth/player-session.js';
import { clearSessionCookie, type SessionCookie } from '../../common/auth/session-cookie.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { AccountService } from './account.service.js';

export interface AccountRoutesOptions {
  account: AccountService;
  cookie: SessionCookie;
}

export function registerAccountRoutes(
  app: ZappyoApp,
  { account, cookie }: AccountRoutesOptions,
): void {
  app.patch('/v1/auth/account', {
    config: { player: 'required' },
    schema: {
      summary: 'Change my display name or preferences',
      tags: ['player-auth'],
      body: UpdatePlayerAccountBodySchema,
      response: { 200: dataOf(PlayerSchema) },
    },
    handler: async (request) => ({
      data: await account.update(requirePlayerSession(request), request.body),
    }),
  });

  app.delete('/v1/auth/account', {
    config: { player: 'required', rateLimit: 'player-login' },
    schema: {
      summary: 'Delete my account and all of my data; needs my password',
      tags: ['player-auth'],
      body: DeletePlayerAccountBodySchema,
    },
    handler: async (request, reply) => {
      await account.delete(requirePlayerSession(request), request.body.password);
      clearSessionCookie(reply, cookie);
      return reply.code(204).send();
    },
  });
}
