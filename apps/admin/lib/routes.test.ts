import { describe, expect, it } from 'vitest';

import { routes } from './routes';

describe('routes', () => {
  it('builds the sign-in paths with an encoded page to return to', () => {
    expect(routes.login()).toBe('/login');
    expect(routes.login('/')).toBe('/login');
    expect(routes.login('/system/admin-users?page=2')).toBe(
      '/login?next=%2Fsystem%2Fadmin-users%3Fpage%3D2',
    );
    expect(routes.loginTwoFactor('/account')).toBe('/login/two-factor?next=%2Faccount');
    expect(routes.accountTwoFactor()).toBe('/account/two-factor');
  });

  it('builds the game paths with the id made safe for the path', () => {
    expect(routes.games()).toBe('/games');
    expect(routes.game('a/b')).toBe('/games/a%2Fb');
    expect(routes.newGame()).toBe('/games/new');
    expect(routes.gameTab('a/b', 'builds')).toBe('/games/a%2Fb/builds');
    expect(routes.gameBuild('a/b', 'c?d')).toBe('/games/a%2Fb/builds/c%3Fd');
  });

  it('builds the settings paths, the screen and each group', () => {
    expect(routes.settings()).toBe('/system/settings');
    expect(routes.settingsGroup('games')).toBe('/system/settings/games');
  });
});
