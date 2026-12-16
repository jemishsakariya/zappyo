import type { SitemapIndex } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { buildRobotsTxt } from './robots-txt';
import {
  buildSitemapIndexXml,
  buildUrlSetXml,
  escapeXml,
  findSitemapFile,
  sitemapFiles,
} from './sitemap-xml';

const ORIGIN = 'https://zappyo.test';

const INDEX: SitemapIndex = {
  sitemaps: [
    { type: 'static', count: 7, pages: 1, lastModified: null },
    { type: 'games', count: 12_001, pages: 3, lastModified: '2026-12-10T08:00:00.000Z' },
    { type: 'tags', count: 0, pages: 0, lastModified: null },
    { type: 'categories', count: 4, pages: 1, lastModified: '2026-12-09T08:00:00.000Z' },
  ],
};

describe('sitemapFiles', () => {
  it('splits a type over numbered files above the limit and skips a type with no URL', () => {
    expect(sitemapFiles(INDEX).map((file) => [file.name, file.type, file.page])).toEqual([
      ['static', 'static', 1],
      ['games-1', 'games', 1],
      ['games-2', 'games', 2],
      ['games-3', 'games', 3],
      ['categories', 'categories', 1],
    ]);
  });
});

describe('findSitemapFile', () => {
  it('finds a file only by the name the index uses', () => {
    expect(findSitemapFile(INDEX, 'games-2.xml')).toMatchObject({ type: 'games', page: 2 });
    expect(findSitemapFile(INDEX, 'categories.xml')).toMatchObject({ type: 'categories', page: 1 });
    for (const name of [
      'games.xml',
      'games-4.xml',
      'games-0.xml',
      'categories-1.xml',
      'tags.xml',
      'users.xml',
      'static',
      'static.xml.gz',
    ]) {
      expect(findSitemapFile(INDEX, name), name).toBeNull();
    }
  });
});

describe('sitemap XML', () => {
  it('escapes the five XML characters', () => {
    expect(escapeXml(`a&b<c>d"e'f`)).toBe('a&amp;b&lt;c&gt;d&quot;e&apos;f');
  });

  it('lists the child files with their newest change', () => {
    expect(buildSitemapIndexXml(sitemapFiles(INDEX).slice(0, 2), ORIGIN)).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '<sitemap><loc>https://zappyo.test/sitemaps/static.xml</loc></sitemap>',
        '<sitemap><loc>https://zappyo.test/sitemaps/games-1.xml</loc><lastmod>2026-12-10T08:00:00.000Z</lastmod></sitemap>',
        '</sitemapindex>',
        '',
      ].join('\n'),
    );
  });

  it('writes absolute, escaped addresses, real change times and game images, nothing else', () => {
    const xml = buildUrlSetXml(
      [
        { path: '/', lastModified: null, imageUrl: null },
        {
          path: '/games/tom-jerry',
          lastModified: '2026-12-10T08:00:00.000Z',
          imageUrl: 'https://assets.test/a.webp?w=1&h=2',
        },
      ],
      ORIGIN,
    );
    expect(xml).toContain(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    );
    expect(xml).toContain('<url><loc>https://zappyo.test/</loc></url>');
    expect(xml).toContain(
      '<url><loc>https://zappyo.test/games/tom-jerry</loc><lastmod>2026-12-10T08:00:00.000Z</lastmod><image:image><image:loc>https://assets.test/a.webp?w=1&amp;h=2</image:loc></image:image></url>',
    );
    expect(xml).not.toContain('priority');
    expect(xml).not.toContain('changefreq');
  });
});

describe('buildRobotsTxt', () => {
  const rules = {
    disallow: ['/favorites', '/internal/', '/old-promo'],
    sitemapPath: '/sitemap.xml',
  };

  it('allows everything but the listed paths in production and links the sitemap index', () => {
    expect(buildRobotsTxt(rules, ORIGIN, true)).toBe(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /favorites',
        'Disallow: /internal/',
        'Disallow: /old-promo',
        '',
        'Sitemap: https://zappyo.test/sitemap.xml',
        '',
      ].join('\n'),
    );
  });

  it('disallows everything outside production', () => {
    expect(buildRobotsTxt(rules, ORIGIN, false)).toBe('User-agent: *\nDisallow: /\n');
  });
});
