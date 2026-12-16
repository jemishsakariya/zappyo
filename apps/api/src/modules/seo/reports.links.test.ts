import { describe, expect, it } from 'vitest';

import { originOf, ownSiteLinksOf, ownSitePathOf } from './reports.links.js';

const OWN = new Set(['https://zappyo.games', 'http://localhost:3000']);

describe('ownSitePathOf', () => {
  it.each([
    ['/games/space-run', '/games/space-run'],
    ['/games/space-run/', '/games/space-run'],
    ['/blog?page=2#top', '/blog'],
    ['/', '/'],
    ['https://zappyo.games/category/puzzle', '/category/puzzle'],
    ['HTTPS://ZAPPYO.GAMES/tag/fun?x=1', '/tag/fun'],
    ['http://localhost:3000/about-us', '/about-us'],
    ['/search?q=a&amp;b=c', '/search'],
  ])('reads %s as the path %s', (href, path) => {
    expect(ownSitePathOf(href, OWN)).toBe(path);
  });

  it.each([
    'https://example.com/games/x',
    '//zappyo.games/games/x',
    'mailto:team@example.com',
    '#section',
    'javascript:alert(1)',
    'games/relative',
    'http://zappyo.games/games/x',
  ])('leaves %s alone (not a link to this site)', (href) => {
    expect(ownSitePathOf(href, OWN)).toBeNull();
  });
});

describe('ownSiteLinksOf', () => {
  it('finds each distinct own-site link once, in order, with either quote style', () => {
    const html = [
      '<p><a href="/games/a">A</a> and <a class="x" href=\'/games/b\'>B</a></p>',
      '<a href="https://example.com/games/a">outside</a>',
      '<a rel="nofollow" href="https://zappyo.games/games/a">again</a>',
      '<a name="anchor">no link</a><img src="/games/c">',
    ].join('');
    expect(ownSiteLinksOf(html, OWN)).toEqual(['/games/a', '/games/b']);
  });

  it('finds nothing in text without links', () => {
    expect(ownSiteLinksOf('<p>Visit /games/a today</p>', OWN)).toEqual([]);
  });
});

describe('originOf', () => {
  it('gives an http(s) origin in lower case, and null for anything else', () => {
    expect(originOf('https://Zappyo.Games/')).toBe('https://zappyo.games');
    expect(originOf('')).toBeNull();
    expect(originOf('ftp://zappyo.games')).toBeNull();
  });
});
