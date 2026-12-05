import { isNavIconName } from '@zappyo/ui';
import { describe, expect, it } from 'vitest';

import { routes } from '@/lib/routes';

import { DEFAULT_NAVIGATION } from './default-navigation';
import { isActiveLink } from './navigation';

describe('isActiveLink', () => {
  it('marks home only on the home page', () => {
    expect(isActiveLink('/', '/')).toBe(true);
    expect(isActiveLink('/favorites', '/')).toBe(false);
  });

  it('marks a link on its own page and on the pages under it', () => {
    expect(isActiveLink('/blog', '/blog')).toBe(true);
    expect(isActiveLink('/blog/my-post', '/blog')).toBe(true);
  });

  it('does not mark a link whose path only starts with the same letters', () => {
    expect(isActiveLink('/new-games-archive', '/new-games')).toBe(false);
    expect(isActiveLink('/games', '/new-games')).toBe(false);
  });
});

describe('DEFAULT_NAVIGATION', () => {
  it('has the prototype main links, built with the route helpers, each with an allowed icon', () => {
    expect(DEFAULT_NAVIGATION.main.map((link) => [link.label, link.href])).toEqual([
      ['Home', routes.home()],
      ['Recently played', routes.recentlyPlayed()],
      ['New games', routes.newGames()],
      ['Popular', routes.popularGames()],
      ['Favorites', routes.favorites()],
    ]);
    for (const link of DEFAULT_NAVIGATION.main) {
      expect(link.icon !== undefined && isNavIconName(link.icon)).toBe(true);
    }
  });

  it('has the footer columns Games, Company and Legal with site paths only', () => {
    expect(DEFAULT_NAVIGATION.footer.map((section) => section.title)).toEqual([
      'Games',
      'Company',
      'Legal',
    ]);
    for (const link of DEFAULT_NAVIGATION.footer.flatMap((section) => section.links)) {
      expect(link.href).toMatch(/^\/[a-z-]*$/);
    }
  });
});
