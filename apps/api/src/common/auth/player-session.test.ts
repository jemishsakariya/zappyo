import { describe, expect, it } from 'vitest';

import { buildTestApp } from '#test/helpers/build-test-app.js';

import { isPlayerOnlyRoute } from './player-session.js';

describe('isPlayerOnlyRoute', () => {
  it('matches /v1/me and everything under it, and nothing else', () => {
    expect(isPlayerOnlyRoute('/v1/me')).toBe(true);
    expect(isPlayerOnlyRoute('/v1/me/favorites')).toBe(true);
    expect(isPlayerOnlyRoute('/v1/media')).toBe(false);
    expect(isPlayerOnlyRoute('/v1/auth/session')).toBe(false);
  });
});

describe('player route startup check', () => {
  it('refuses a /v1/me route that does not require a player', async () => {
    const built = await buildTestApp();
    const { app } = built;
    expect(() => app.get('/v1/me/forgotten', () => ({}))).toThrow(
      /GET \/v1\/me\/forgotten must declare config.player: 'required'/,
    );
    expect(() =>
      app.get('/v1/me/optional', { config: { player: 'optional' } }, () => ({})),
    ).toThrow(/must declare config.player: 'required'/);
    await built.close();
  });

  it('refuses an admin route that reads the player session', async () => {
    const built = await buildTestApp();
    const { app } = built;
    expect(() =>
      app.get(
        '/v1/admin/mixed',
        { config: { permission: 'games.view', player: 'optional' } },
        () => ({}),
      ),
    ).toThrow(/cannot read a player session/);
    await built.close();
  });

  it('answers 401 on a required route without a session, before the handler runs', async () => {
    const built = await buildTestApp();
    const { app } = built;
    let didRun = false;
    app.get('/v1/me/thing', { config: { player: 'required' } }, () => {
      didRun = true;
      return {};
    });
    const response = await app.inject({ url: '/v1/me/thing' });
    expect(response.statusCode).toBe(401);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(didRun).toBe(false);
    await built.close();
  });
});
