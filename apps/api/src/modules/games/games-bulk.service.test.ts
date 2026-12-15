/**
 * The bulk runner on its own (P2-BE-24): which service call and permission each action uses, the order of
 * the results, and how a refused game and an unexpected fault are reported. The rules of each call are
 * tested against the database in `games-bulk.routes.integration.test.ts`.
 */
import type { BulkGamesBody, PermissionKey } from '@zappyo/validation';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import { BULK_ACTION_PERMISSIONS, createGamesBulkService } from './games-bulk.service.js';

const GAME_A = '0190f0f0-0000-7000-8000-00000000000a';
const GAME_B = '0190f0f0-0000-7000-8000-00000000000b';
const GAME_C = '0190f0f0-0000-7000-8000-00000000000c';
const CATEGORY = '0190f0f0-0000-7000-8000-0000000000ca';
const CONTEXT = { ip: '127.0.0.1', userAgent: undefined, requestId: 'req_test' };

function actorWith(permissions: readonly PermissionKey[]): AdminSessionContext {
  return {
    sessionId: 'session',
    adminUserId: 'admin',
    email: 'admin@example.test',
    displayName: 'Admin',
    state: 'ACTIVE',
    roles: [],
    permissions,
    csrfTokenHash: '',
    expiresAt: new Date(),
  };
}

const EVERYTHING = actorWith(['games.publish', 'games.delete', 'games.edit']);

/** A bulk runner whose game service records each call and throws what `failures` names. */
function setUp(options: { failures?: Record<string, Error>; categoryExists?: boolean } = {}) {
  const calls: string[] = [];
  const logged: Array<Record<string, unknown>> = [];
  function record(call: string, gameId: string) {
    calls.push(`${call} ${gameId}`);
    const failure = options.failures?.[gameId];
    if (failure !== undefined) {
      throw failure;
    }
  }
  const logger = pino(
    { level: 'error' },
    {
      write: (line: string) => {
        const parsed: unknown = JSON.parse(line);
        if (typeof parsed === 'object' && parsed !== null) {
          logged.push(Object.fromEntries(Object.entries(parsed)));
        }
      },
    },
  );
  const service = createGamesBulkService({
    cacheInvalidator: { combine: (work) => work() },
    games: {
      changeStatus: (_actor, gameId, action) => {
        record(action, gameId);
        // The bulk runner does not read the changed game, so this fake answers with a refusal instead.
        return Promise.reject(
          new ConflictError('INVALID_STATE_TRANSITION', 'Refused by the fake.'),
        );
      },
      remove: (_actor, gameId) => {
        record('remove', gameId);
        return Promise.resolve();
      },
      setPrimaryCategory: (_actor, gameId, categoryId) => {
        record(`setPrimaryCategory ${categoryId}`, gameId);
        return Promise.resolve();
      },
    },
    categoryExists: (categoryId) => {
      calls.push(`categoryExists ${categoryId}`);
      return Promise.resolve(options.categoryExists ?? true);
    },
    logger,
  });
  return { service, calls, logged };
}

describe('createGamesBulkService', () => {
  it('needs the permission of the one-game route for each action', () => {
    expect(BULK_ACTION_PERMISSIONS).toEqual({
      PUBLISH: 'games.publish',
      UNPUBLISH: 'games.publish',
      ARCHIVE: 'games.publish',
      DELETE: 'games.delete',
      SET_CATEGORY: 'games.edit',
    });
  });

  it.each([
    ['PUBLISH', 'publish'],
    ['UNPUBLISH', 'unpublish'],
    ['ARCHIVE', 'archive'],
  ] as const)('runs %s as the %s status change for each game, in order', async (action, call) => {
    const { service, calls } = setUp();
    const results = await service.run(EVERYTHING, { action, gameIds: [GAME_A, GAME_B] }, CONTEXT);
    expect(calls).toEqual([`${call} ${GAME_A}`, `${call} ${GAME_B}`]);
    expect(results.map((result) => result.gameId)).toEqual([GAME_A, GAME_B]);
  });

  it('runs DELETE as remove and SET_CATEGORY as setPrimaryCategory', async () => {
    const { service, calls } = setUp();
    const deleted = await service.run(EVERYTHING, { action: 'DELETE', gameIds: [GAME_A] }, CONTEXT);
    expect(deleted).toEqual([{ gameId: GAME_A, isSuccess: true, error: null }]);
    await service.run(
      EVERYTHING,
      { action: 'SET_CATEGORY', gameIds: [GAME_B], categoryId: CATEGORY },
      CONTEXT,
    );
    expect(calls).toEqual([
      `remove ${GAME_A}`,
      `categoryExists ${CATEGORY}`,
      `setPrimaryCategory ${CATEGORY} ${GAME_B}`,
    ]);
  });

  it('refuses the whole request without the action’s permission, before any game', async () => {
    const cases: Array<[PermissionKey[], BulkGamesBody]> = [
      [['games.edit', 'games.delete'], { action: 'PUBLISH', gameIds: [GAME_A] }],
      [['games.edit', 'games.delete'], { action: 'UNPUBLISH', gameIds: [GAME_A] }],
      [['games.edit', 'games.delete'], { action: 'ARCHIVE', gameIds: [GAME_A] }],
      [['games.edit', 'games.publish'], { action: 'DELETE', gameIds: [GAME_A] }],
      [
        ['games.publish', 'games.delete'],
        { action: 'SET_CATEGORY', gameIds: [GAME_A], categoryId: CATEGORY },
      ],
    ];
    for (const [permissions, body] of cases) {
      const { service, calls } = setUp();
      await expect(service.run(actorWith(permissions), body, CONTEXT)).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      expect(calls, body.action).toEqual([]);
    }
  });

  it('refuses the whole request when the category does not exist', async () => {
    const { service, calls } = setUp({ categoryExists: false });
    await expect(
      service.run(
        EVERYTHING,
        { action: 'SET_CATEGORY', gameIds: [GAME_A], categoryId: CATEGORY },
        CONTEXT,
      ),
    ).rejects.toMatchObject({
      constructor: ValidationError,
      code: 'VALIDATION_ERROR',
      details: { categoryId: CATEGORY },
    });
    expect(calls).toEqual([`categoryExists ${CATEGORY}`]);
  });

  it('reports each refused game with its code, message and details and goes on', async () => {
    const notReady = new BusinessRuleError('GAME_NOT_READY', 'This game is not ready to publish.', {
      isReady: false,
      missing: ['icon'],
    });
    const { service, calls, logged } = setUp({
      failures: {
        [GAME_A]: notReady,
        [GAME_C]: new NotFoundError('NOT_FOUND', 'This game does not exist.'),
      },
    });

    const results = await service.run(
      EVERYTHING,
      { action: 'DELETE', gameIds: [GAME_A, GAME_B, GAME_C] },
      CONTEXT,
    );

    expect(calls).toHaveLength(3);
    expect(results).toEqual([
      {
        gameId: GAME_A,
        isSuccess: false,
        error: {
          code: 'GAME_NOT_READY',
          message: 'This game is not ready to publish.',
          details: { isReady: false, missing: ['icon'] },
        },
      },
      { gameId: GAME_B, isSuccess: true, error: null },
      {
        gameId: GAME_C,
        isSuccess: false,
        error: { code: 'NOT_FOUND', message: 'This game does not exist.' },
      },
    ]);
    expect(Object.keys(results[2]?.error ?? {})).toEqual(['code', 'message']);
    expect(logged).toEqual([]);
  });

  it('logs an unexpected fault and reports it for that game only', async () => {
    const { service, logged } = setUp({
      failures: {
        [GAME_A]: new Error('connection lost'),
        [GAME_B]: new ConflictError('INVALID_STATE_TRANSITION', 'This game is already archived.'),
      },
    });

    const results = await service.run(
      EVERYTHING,
      { action: 'DELETE', gameIds: [GAME_A, GAME_B, GAME_C] },
      CONTEXT,
    );

    expect(results.map((result) => result.error?.code ?? 'OK')).toEqual([
      'INTERNAL_ERROR',
      'INVALID_STATE_TRANSITION',
      'OK',
    ]);
    expect(results[0]?.error?.message).toBe(
      'Something went wrong with this game. Try it again on its own.',
    );
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({
      msg: 'bulk game action failed',
      gameId: GAME_A,
      action: 'DELETE',
    });
  });
});
