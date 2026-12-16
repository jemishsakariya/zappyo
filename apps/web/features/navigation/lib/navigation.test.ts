import { describe, expect, it } from 'vitest';

import { isActiveLink, menuLinkAttributes, type NavigationLink } from './navigation';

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

describe('menuLinkAttributes', () => {
  const link = (overrides: Partial<NavigationLink>): NavigationLink => ({
    label: 'Blog',
    href: '/blog',
    isExternal: false,
    opensNewTab: false,
    ...overrides,
  });

  it('gives a link to this site in the same tab no target and no rel', () => {
    expect(menuLinkAttributes(link({}))).toEqual({});
  });

  it('gives a link to another site rel="noopener noreferrer", in the same tab unless asked', () => {
    expect(menuLinkAttributes(link({ href: 'https://x.test', isExternal: true }))).toEqual({
      rel: 'noopener noreferrer',
    });
    expect(
      menuLinkAttributes(link({ href: 'https://x.test', isExternal: true, opensNewTab: true })),
    ).toEqual({ target: '_blank', rel: 'noopener noreferrer' });
  });

  it('opens a link to this site in a new tab when the admin asked for it', () => {
    expect(menuLinkAttributes(link({ opensNewTab: true }))).toEqual({ target: '_blank' });
  });
});
