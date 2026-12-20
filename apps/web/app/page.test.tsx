import type { PublicHomepageSection } from '@zappyo/validation';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { gameSummary } from '@/test/fixtures/game-summary';
import { getHomepage } from '@/services/homepage.service';
import { getPublicSettings } from '@/services/settings.service';

import HomePage, { generateMetadata } from './page';

vi.mock('@/services/settings.service', () => ({ getPublicSettings: vi.fn() }));
vi.mock('@/services/homepage.service', () => ({ getHomepage: vi.fn() }));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    allowIndexing: true,
    webOrigin: 'https://zappyo.test',
    mediaOrigin: 'https://assets.zappyo.test',
  }),
}));

const SETTINGS = {
  siteName: 'Zappyo',
  tagline: 'Free games in your browser',
  defaultTheme: 'dark' as const,
  accent: 'purple' as const,
  branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
  maintenance: { isEnabled: false, message: '', retryAfterSeconds: 600 },
  trustedExternalDomains: [],
  registrationOpen: false,
  submissionsOpen: true,
  adSources: { providers: [], consentTool: 'NONE' as const },
  analyticsCollecting: false,
  googleAnalyticsMeasurementId: null,
  features: { ratings: true, favorites: true, gameReports: true },
};

function game(slug: string) {
  return gameSummary({ slug, title: slug.toUpperCase() });
}

const SECTIONS: PublicHomepageSection[] = [
  {
    key: 'featured',
    title: 'Featured',
    type: 'FEATURED',
    label: 'Game of the week',
    games: [game('hero'), game('side-1'), game('side-2')],
    heroImageUrl: null,
  },
  {
    key: 'trending',
    title: 'Trending now',
    type: 'TRENDING',
    games: [game('t-1'), game('t-2')],
    largeTilePositions: [1],
    categories: [],
  },
  { key: 'new', title: 'New this week', type: 'NEW', games: [game('n-1')] },
  { key: 'recent', title: 'Continue playing', type: 'RECENTLY_PLAYED', limit: 10 },
  { key: 'most', title: 'Most played', type: 'MOST_PLAYED', games: [game('m-1')] },
  { key: 'intro', title: 'Free online games', type: 'SEO_TEXT', bodyHtml: '<p>No downloads.</p>' },
  {
    key: 'dev',
    title: 'Developers',
    type: 'DEVELOPER_CTA',
    heading: 'Make games?',
    text: 'Send us your game.',
    linkLabel: 'Submit your game',
  },
];

describe('HomePage', () => {
  it('has one h1, and the section headings in the order the API gives', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue(SETTINGS);
    vi.mocked(getHomepage).mockResolvedValue(SECTIONS);
    render(await HomePage());
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([
      'Zappyo: Free games in your browser',
    ]);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Trending now',
      'New this week',
      'Most played',
      'Free online games',
      'Make games?',
    ]);
  });

  it('draws the hero as one link to its game, with the side tiles and a 2×2 first trending tile', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue(SETTINGS);
    vi.mocked(getHomepage).mockResolvedValue(SECTIONS);
    render(await HomePage());
    const featured = screen.getByRole('region', { name: 'Featured' });
    const links = Array.from(featured.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/games/hero', '/games/side-1', '/games/side-2']);
    const trending = screen.getByRole('region', { name: 'Trending now' });
    expect(trending.querySelector('[data-size="2x2"]')?.getAttribute('href')).toBe('/games/t-1');
    expect(screen.getByRole('link', { name: 'Submit your game' }).getAttribute('href')).toBe(
      '/submit-game',
    );
  });

  it('leaves out the developer block while submissions are closed (P6-FE-06)', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue({ ...SETTINGS, submissionsOpen: false });
    vi.mocked(getHomepage).mockResolvedValue(SECTIONS);
    render(await HomePage());
    expect(screen.getByRole('heading', { level: 2, name: 'Free online games' })).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Make games?' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Submit your game' })).toBeNull();
  });

  it('is indexed, with the site name and tagline as its title', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue(SETTINGS);
    const metadata = await generateMetadata();
    expect(metadata.title).toEqual({ absolute: 'Zappyo: Free games in your browser' });
    expect(metadata.robots).toEqual({ index: true, follow: true });
  });
});
