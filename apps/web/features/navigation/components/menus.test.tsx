import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { SiteBrand } from '../lib/load-brand';
import type { NavigationLink, NavigationSection } from '../lib/navigation';
import { HeaderNav } from './header-nav';
import { SiteFooter } from './site-footer';

vi.mock('next/navigation', () => ({ usePathname: () => '/blog' }));

const BRAND: SiteBrand = {
  siteName: 'Zappyo',
  tagline: 'Free games',
  logoUrl: null,
  iconUrl: null,
};

function siteLink(label: string, href: string): NavigationLink {
  return { label, href, isExternal: false, opensNewTab: false };
}

function otherSiteLink(label: string, href: string, opensNewTab: boolean): NavigationLink {
  return { label, href, isExternal: true, opensNewTab };
}

const SECTIONS: NavigationSection[] = [
  { title: 'Games', links: [siteLink('All games', '/games'), siteLink('New games', '/new-games')] },
  {
    title: 'Company',
    links: [
      siteLink('Blog', '/blog'),
      otherSiteLink('Our studio', 'https://studio.test/', false),
      { ...siteLink('Press kit', '/press'), opensNewTab: true },
    ],
  },
];

describe('SiteFooter', () => {
  it('draws exactly the given columns and links, in order', () => {
    render(<SiteFooter brand={BRAND} sections={SECTIONS} social={[]} />);
    const footer = screen.getByRole('contentinfo');
    expect(
      within(footer)
        .getAllByRole('heading')
        .map((heading) => heading.textContent),
    ).toEqual(['Games', 'Company']);
    const games = within(footer).getByRole('heading', { name: 'Games' }).parentElement;
    expect(
      within(games ?? footer)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['All games', '/games'],
      ['New games', '/new-games'],
    ]);
    expect(within(footer).queryByRole('navigation', { name: 'Social' })).toBeNull();
  });

  it('gives a link to another site a safe rel, and a new tab only when asked', () => {
    render(<SiteFooter brand={BRAND} sections={SECTIONS} social={[]} />);
    const studio = screen.getByRole('link', { name: 'Our studio' });
    expect(studio.getAttribute('href')).toBe('https://studio.test/');
    expect(studio.getAttribute('rel')).toBe('noopener noreferrer');
    expect(studio.getAttribute('target')).toBeNull();

    const blog = screen.getByRole('link', { name: 'Blog' });
    expect(blog.getAttribute('rel')).toBeNull();
    expect(blog.getAttribute('target')).toBeNull();

    const pressKit = screen.getByRole('link', { name: 'Press kit' });
    expect(pressKit.getAttribute('target')).toBe('_blank');
    expect(pressKit.getAttribute('rel')).toBeNull();
  });

  it('lists the social profiles under the tagline', () => {
    render(
      <SiteFooter
        brand={BRAND}
        sections={[]}
        social={[otherSiteLink('YouTube', 'https://youtube.test/@zappyo', true)]}
      />,
    );
    const social = screen.getByRole('navigation', { name: 'Social' });
    const youtube = within(social).getByRole('link', { name: 'YouTube' });
    expect(youtube.getAttribute('href')).toBe('https://youtube.test/@zappyo');
    expect(youtube.getAttribute('rel')).toBe('noopener noreferrer');
    expect(youtube.getAttribute('target')).toBe('_blank');
  });

  it('draws only the brand column without menus', () => {
    render(<SiteFooter brand={BRAND} sections={[]} social={[]} />);
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).queryAllByRole('heading')).toEqual([]);
    expect(within(footer).getByText('Free games')).toBeDefined();
  });
});

describe('HeaderNav', () => {
  it('draws the header links, marking the page being shown', () => {
    render(
      <HeaderNav
        placement="header"
        links={[siteLink('Blog', '/blog'), otherSiteLink('Shop', 'https://shop.test/', true)]}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Header' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Blog', 'Shop']);
    expect(screen.getByRole('link', { name: 'Blog' }).getAttribute('aria-current')).toBe('page');
    const shop = screen.getByRole('link', { name: 'Shop' });
    expect(shop.getAttribute('aria-current')).toBeNull();
    expect(shop.getAttribute('rel')).toBe('noopener noreferrer');
    expect(shop.getAttribute('target')).toBe('_blank');
  });

  it('draws nothing without links', () => {
    const { container } = render(<HeaderNav placement="header" links={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
