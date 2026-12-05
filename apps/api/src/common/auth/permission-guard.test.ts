import { describe, expect, it } from 'vitest';

import { buildTestApp } from '#test/helpers/build-test-app.js';

import { isRouteAccess } from './permission-guard.js';

describe('isRouteAccess', () => {
  it('accepts the three markers and every permission key', () => {
    for (const value of [
      'public',
      'any-session',
      'authenticated',
      'games.view',
      'admin-users.manage',
    ]) {
      expect(isRouteAccess(value)).toBe(true);
    }
  });

  it('refuses anything else', () => {
    for (const value of [undefined, '', 'admin', 'games.*', 'GAMES.VIEW', 42]) {
      expect(isRouteAccess(value)).toBe(false);
    }
  });
});

describe('admin route startup check', () => {
  it('refuses to register an admin route without a permission', async () => {
    const built = await buildTestApp();
    const { app } = built;
    expect(() => app.get('/v1/admin/forgotten', () => ({}))).toThrow(
      /GET \/v1\/admin\/forgotten must declare config.permission/,
    );
    await built.close();
  });

  it('refuses a permission that does not exist', async () => {
    const built = await buildTestApp();
    const { app } = built;
    // A misspelt key, as a JavaScript caller could pass it; TypeScript would stop it in our own code.
    const config = {};
    Reflect.set(config, 'permission', 'games.viwe');
    expect(() => app.post('/v1/admin/typo', { config }, () => ({}))).toThrow(
      /must declare config.permission/,
    );
    await built.close();
  });

  it('accepts declared admin routes and lists them, and leaves other routes alone', async () => {
    const built = await buildTestApp();
    const { app } = built;
    app.get('/v1/admin/declared', { config: { permission: 'games.view' } }, () => ({}));
    app.get('/v1/not-admin', () => ({}));
    expect(app.adminRoutes).toContainEqual({
      method: 'GET',
      url: '/v1/admin/declared',
      access: 'games.view',
    });
    expect(app.adminRoutes.some((route) => route.url === '/v1/not-admin')).toBe(false);
    await built.close();
  });

  it('lists the routes the app itself registers', async () => {
    const built = await buildTestApp();
    const { app } = built;
    expect(app.adminRoutes).toContainEqual({
      method: 'POST',
      url: '/v1/admin/auth/login',
      access: 'public',
    });
    await built.close();
  });
});
