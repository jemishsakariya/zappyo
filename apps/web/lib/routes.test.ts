import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SLUG_PATTERN } from '@zappyo/validation';

import { isReservedSlug, RESERVED_SLUGS, routes, withListQuery } from './routes';

describe('routes', () => {
  it.each([
    [routes.home(), '/'],
    [routes.games(), '/games'],
    [routes.game('car-racing'), '/games/car-racing'],
    [routes.category('puzzle'), '/category/puzzle'],
    [routes.tag('retro'), '/tag/retro'],
    [routes.collection('best-of-2026'), '/collection/best-of-2026'],
    [routes.collection('best-of-2026', { page: 2 }), '/collection/best-of-2026?page=2'],
    [routes.newGames(), '/new-games'],
    [routes.popularGames(), '/popular-games'],
    [routes.trendingGames(), '/trending-games'],
    [routes.search(), '/search'],
    [routes.favorites(), '/favorites'],
    [routes.recentlyPlayed(), '/recently-played'],
    [routes.login(), '/login'],
    [routes.register(), '/register'],
    [routes.login('/account'), '/login?next=%2Faccount'],
    [routes.forgotPassword(), '/forgot-password'],
    [routes.resetPassword(), '/reset-password'],
    [routes.verifyEmail(), '/verify-email'],
    [routes.account(), '/account'],
    [routes.blog(), '/blog'],
    [routes.blogPost('how-we-test'), '/blog/how-we-test'],
    [routes.blogCategory('news'), '/blog/category/news'],
    [routes.faq(), '/faq'],
    [routes.cmsPage('about-us'), '/about-us'],
    [routes.contactUs(), '/contact-us'],
    [routes.submitGame(), '/submit-game'],
    [routes.submitGameVerify(), '/submit-game/verify'],
    [routes.robots(), '/robots.txt'],
    [routes.sitemapIndex(), '/sitemap.xml'],
    [routes.sitemap('games'), '/sitemaps/games.xml'],
    [routes.adsTxt(), '/ads.txt'],
  ])('%s is %s', (actual, expected) => {
    expect(actual).toBe(expected);
  });

  it('adds page and sort, but never page 1 or the default sort', () => {
    expect(routes.games({ page: 1 })).toBe('/games');
    expect(routes.games({ sort: 'popular' })).toBe('/games');
    expect(routes.games({ page: 2 })).toBe('/games?page=2');
    expect(routes.games({ sort: 'new' })).toBe('/games?sort=new');
    expect(routes.category('puzzle', { sort: 'rated', page: 3 })).toBe(
      '/category/puzzle?sort=rated&page=3',
    );
    expect(routes.tag('retro', { page: 1, sort: 'popular' })).toBe('/tag/retro');
    expect(routes.newGames({ page: 4 })).toBe('/new-games?page=4');
    expect(routes.blog({ page: 2 })).toBe('/blog?page=2');
  });

  it('uses the list default sort given', () => {
    expect(withListQuery('/new-games', { sort: 'new' }, 'new')).toBe('/new-games');
    expect(withListQuery('/new-games', { sort: 'popular' }, 'new')).toBe('/new-games?sort=popular');
  });

  it('refuses a page that is not a whole number from 1', () => {
    expect(() => routes.games({ page: 0 })).toThrow(RangeError);
    expect(() => routes.games({ page: 1.5 })).toThrow(RangeError);
  });

  it('encodes slugs and search text', () => {
    expect(routes.game('a b/c')).toBe('/games/a%20b%2Fc');
    expect(routes.cmsPage('über')).toBe('/%C3%BCber');
    expect(routes.search('  car racing & more ')).toBe('/search?q=car+racing+%26+more');
    expect(routes.search('cars', { page: 2 })).toBe('/search?q=cars&page=2');
    expect(routes.search('   ')).toBe('/search');
  });
});

describe('reserved slugs', () => {
  it('holds every first-level folder of the app, route groups opened', () => {
    const appFolder = join(import.meta.dirname, '../app');
    const folders = (folder: string): string[] =>
      readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((entry) =>
          /^\(.+\)$/.test(entry.name) ? folders(join(folder, entry.name)) : [entry.name],
        );
    const firstLevel = folders(appFolder);

    expect(firstLevel).toContain('games');
    // The CMS page route itself (`(content)/[slug]`) is the one dynamic first-level folder.
    expect(firstLevel.filter((name) => name.startsWith('['))).toEqual(['[slug]']);
    for (const name of firstLevel.filter((folder) => !folder.startsWith('['))) {
      // A file route such as `manifest.webmanifest` can never be a page slug: slugs have no dots.
      if (!SLUG_PATTERN.test(name)) {
        expect(name, `/${name} is a file route`).toContain('.');
        continue;
      }
      expect(isReservedSlug(name), `/${name} is a website folder`).toBe(true);
    }
  });

  it('keeps the paths of the proxy and the admin panel too', () => {
    for (const slug of ['api', 'sitemaps', 'admin', 'preview']) {
      expect(isReservedSlug(slug)).toBe(true);
    }
    expect(RESERVED_SLUGS).toHaveLength(25);
  });

  it('allows ordinary CMS slugs and ignores case', () => {
    expect(isReservedSlug('about-us')).toBe(false);
    expect(isReservedSlug('Games')).toBe(true);
  });
});
