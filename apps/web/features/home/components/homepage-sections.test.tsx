import type { PublicHomepageSection } from '@zappyo/validation';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AdServicesProvider } from '@/features/ads';
import { ADS_OFF_CONFIG, testModeAdsConfig, testPlacement } from '@/test/fixtures/ads-config';
import { gameSummary } from '@/test/fixtures/game-summary';

import { HomepageSections } from './homepage-sections';

const config = vi.hoisted(() => ({
  webOrigin: 'https://zappyo.test',
  mediaOrigin: 'https://assets.zappyo.test',
}));

vi.mock('@/lib/config', () => ({ getConfig: () => config }));

const GAMES = [gameSummary({ slug: 'a', title: 'A' }), gameSummary({ slug: 'b', title: 'B' })];

function renderOne(section: PublicHomepageSection) {
  return render(
    <HomepageSections sections={[section]} adsConfig={ADS_OFF_CONFIG} submissionsOpen />,
  );
}

describe('HomepageSections', () => {
  it('draws a category strip with See all to the category', () => {
    renderOne({
      key: 'c',
      title: 'Puzzle games',
      type: 'CATEGORY',
      games: GAMES,
      category: { slug: 'puzzle', name: 'Puzzle', colorHue: 200 },
    });
    expect(screen.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe(
      '/category/puzzle',
    );
    expect(screen.getByRole('region', { name: 'Puzzle games' })).toBeDefined();
    expect(screen.getByRole('region', { name: 'Puzzle games, scrolls sideways' })).toBeDefined();
  });

  it('draws a collection strip with See all to the collection', () => {
    renderOne({
      key: 'k',
      title: 'Staff picks',
      type: 'COLLECTION',
      games: GAMES,
      collection: { slug: 'staff-picks', title: 'Staff picks' },
    });
    expect(screen.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe(
      '/collection/staff-picks',
    );
  });

  it('draws popular categories as cards and recommended games as tiles', () => {
    render(
      <HomepageSections
        sections={[
          {
            key: 'cats',
            title: 'Popular categories',
            type: 'CATEGORIES',
            categories: [
              {
                slug: 'puzzle',
                name: 'Puzzle',
                parentSlug: null,
                depth: 1,
                colorHue: 200,
                iconUrl: null,
                isFeatured: true,
                isIndexable: true,
                gamesCount: 12,
              },
            ],
          },
          { key: 'rec', title: 'Recommended', type: 'RECOMMENDED', games: GAMES },
        ]}
        adsConfig={ADS_OFF_CONFIG}
        submissionsOpen
      />,
    );
    expect(screen.getByRole('link', { name: /Puzzle/ }).getAttribute('href')).toBe(
      '/category/puzzle',
    );
    expect(screen.getAllByRole('link', { name: /^(A|B)$/ })).toHaveLength(2);
  });

  it('draws a promotional banner with its link, opening another site safely', () => {
    renderOne({
      key: 'promo',
      title: 'Promo',
      type: 'PROMO_BANNER',
      headline: 'Winter games',
      text: 'Snow and ice.',
      linkUrl: 'https://partner.example.test/winter',
      linkLabel: 'Play now',
      colorHue: 200,
    });
    const link = screen.getByRole('link', { name: 'Play now' });
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByRole('heading', { name: 'Winter games' })).toBeDefined();
  });

  it('draws nothing for a visitor without favorites or plays, nor for an ad slot while ads are off', () => {
    const { container } = render(
      <HomepageSections
        sections={[
          { key: 'r', title: 'Continue playing', type: 'RECENTLY_PLAYED', limit: 10 },
          { key: 'f', title: 'Your favorites', type: 'FAVORITES', limit: 10 },
          { key: 'ad', title: 'Ad', type: 'AD_SLOT', placementKey: 'home_leaderboard' },
        ]}
        adsConfig={ADS_OFF_CONFIG}
        submissionsOpen
      />,
    );
    expect(container.textContent).toBe('');
  });

  it('draws the ad slot of the section’s placement on the home page when it is on', () => {
    const { container } = render(
      <AdServicesProvider providers={[]} testMode mediaOrigin="https://media.zappyo.test">
        <HomepageSections
          sections={[{ key: 'ad', title: 'Ad', type: 'AD_SLOT', placementKey: 'home_leaderboard' }]}
          adsConfig={testModeAdsConfig([testPlacement('home_leaderboard')])}
          submissionsOpen
        />
      </AdServicesProvider>,
    );
    expect(screen.getByText('Advertisement')).toBeDefined();
    const slot = container.querySelector('[data-ad-placement="home_leaderboard"]');
    expect(slot?.getAttribute('data-ad-provider')).toBe('test');
  });

  it('cleans the intro text before drawing it', () => {
    renderOne({
      key: 'intro',
      title: 'About',
      type: 'SEO_TEXT',
      bodyHtml: '<p>Play</p><script>alert(1)</script>',
    });
    expect(screen.getByText('Play')).toBeDefined();
    expect(document.querySelector('script')).toBeNull();
  });

  it('draws the developer block only while submissions are open (P6-FE-06)', () => {
    const developer: PublicHomepageSection = {
      key: 'dev',
      title: 'Developers',
      type: 'DEVELOPER_CTA',
      heading: 'Make games?',
      text: '',
      linkLabel: 'Submit your game',
    };
    const open = render(
      <HomepageSections sections={[developer]} adsConfig={ADS_OFF_CONFIG} submissionsOpen />,
    );
    expect(screen.getByRole('link', { name: 'Submit your game' }).getAttribute('href')).toBe(
      '/submit-game',
    );
    open.unmount();

    const closed = render(
      <HomepageSections
        sections={[developer]}
        adsConfig={ADS_OFF_CONFIG}
        submissionsOpen={false}
      />,
    );
    expect(closed.container.textContent).toBe('');
  });
});
