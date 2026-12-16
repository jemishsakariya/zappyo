import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { publicGame } from '@/test/fixtures/public-game';

import { GameInfoPanel } from './game-info-panel';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    webOrigin: 'https://zappyo.test',
    mediaOrigin: 'https://assets.zappyo.test',
  }),
}));

const NOW = new Date('2026-12-21T10:00:00.000Z');

const FULL = publicGame({
  longDescriptionHtml: '<p>Race around the city.</p><script>window.hacked = true</script>',
  howToPlayHtml: '<p>Hold the gas and steer.</p>',
  featuresHtml: '<ul><li>Ten tracks</li></ul>',
  tipsHtml: '<p>Brake before corners.</p>',
  additionalContentHtml: '<p>Made in a weekend.</p>',
  controls: [
    { key: 'Arrow keys', action: 'Steer' },
    { key: 'Space', action: 'Brake' },
  ],
  screenshots: [
    {
      url: 'https://assets.zappyo.test/media/2026/12/shot/w1280.webp',
      width: 1280,
      height: 720,
      altText: 'The city track',
    },
  ],
  categories: [
    { slug: 'racing', name: 'Racing', colorHue: 35 },
    { slug: 'cars', name: 'Cars', colorHue: null },
  ],
  tags: [{ slug: '3d', name: '3d' }],
  developerName: 'Kite & Co.',
  developerWebsite: 'https://kite.example',
  publisher: 'Big Games',
  releasedAt: '2026-07-14',
  contentUpdatedAt: '2026-12-01T10:00:00.000Z',
  playsCount: 4_700_000,
  rating: { likes: 80, dislikes: 20, likePercent: 80 },
  ageClassification: 'TEEN',
});

function headings(): string[] {
  return screen.getAllByRole('heading').map((heading) => heading.textContent);
}

describe('GameInfoPanel', () => {
  it('draws every block the game has, in the design’s order', () => {
    render(<GameInfoPanel game={FULL} now={NOW} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Car Racing');
    expect(headings()).toEqual([
      'Car Racing',
      'How to play',
      'Controls',
      'Features',
      'Tips and tricks',
      'Screenshots',
      'Details',
    ]);
    expect(screen.getByText('80%')).toBeDefined();
    expect(screen.getByText('4.7M plays')).toBeDefined();
    expect(screen.getByText('Updated 2 weeks ago')).toBeDefined();
    expect(screen.getByText('HTML5')).toBeDefined();
    expect(screen.getByText('Race around the city.')).toBeDefined();
    expect(screen.getByText('Made in a weekend.')).toBeDefined();
    expect(screen.getByRole('img', { name: 'The city track' })).toBeDefined();
  });

  it('draws the controls as key caps', () => {
    const { container } = render(<GameInfoPanel game={FULL} now={NOW} />);
    expect([...container.querySelectorAll('kbd')].map((key) => key.textContent)).toEqual([
      'Arrow keys',
      'Space',
    ]);
    expect(screen.getByText('Steer')).toBeDefined();
  });

  it('links the categories, the primary one first, and the tags', () => {
    render(<GameInfoPanel game={FULL} now={NOW} />);
    const pills = within(screen.getByRole('list', { name: 'Categories and tags' })).getAllByRole(
      'link',
    );
    expect(pills.map((pill) => [pill.textContent, pill.getAttribute('href')])).toEqual([
      ['Racing', '/category/racing'],
      ['Cars', '/category/cars'],
      ['# 3d', '/tag/3d'],
    ]);
  });

  it('gives the details and the credits, the developer linked without passing ranking on', () => {
    const { container } = render(<GameInfoPanel game={FULL} now={NOW} />);
    const details = [...container.querySelectorAll('dt')].map(
      (term) => `${term.textContent ?? ''}: ${term.nextElementSibling?.textContent ?? ''}`,
    );
    expect(details).toEqual(['Plays on: Desktop only', 'Age rating: Teen', 'Language: English']);
    const developer = screen.getByRole('link', { name: 'Kite & Co.' });
    expect(developer.getAttribute('href')).toBe('https://kite.example');
    expect(developer.getAttribute('rel')).toBe('nofollow noopener noreferrer');
    expect(container.textContent).toContain('Publisher: Big Games');
    expect(container.textContent).toContain('Released Jul 2026');
  });

  it('never runs a script from a description', () => {
    const { container } = render(<GameInfoPanel game={FULL} now={NOW} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.innerHTML).not.toContain('hacked');
  });

  it('leaves out every block the game has no content for', () => {
    const { container } = render(<GameInfoPanel game={publicGame()} now={NOW} />);
    expect(headings()).toEqual(['Car Racing', 'Details']);
    // Without a long description, the short one stands in.
    expect(screen.getByText('Race cars.')).toBeDefined();
    expect(screen.queryByText(/plays$/)).toBeNull();
    expect(screen.queryByText(/%$/)).toBeNull();
    expect(screen.queryByRole('list', { name: 'Categories and tags' })).toBeNull();
    expect(container.textContent).not.toContain('Developer');
    expect(container.textContent).not.toContain('Released');
    expect(screen.getByText('Updated 2 weeks ago')).toBeDefined();
  });

  it('shows no engine for a game on an external site, and no publisher equal to the developer', () => {
    const external = publicGame({
      developerName: 'Solo Dev',
      publisher: 'Solo Dev',
      play: {
        ...publicGame().play,
        engine: 'EXTERNAL_IFRAME',
      },
    });
    const { container } = render(<GameInfoPanel game={external} now={NOW} />);
    expect(container.textContent).not.toContain('Publisher');
    expect(container.textContent).toContain('Developer: Solo Dev');
    expect(screen.queryByText('HTML5')).toBeNull();
  });

  it('shows the game’s FAQ after the pills, with group titles only when there are several', () => {
    const one = publicGame({
      faqs: [{ title: 'Help', faqs: [{ question: 'Is it free?', answerHtml: '<p>Yes.</p>' }] }],
    });
    const { unmount } = render(<GameInfoPanel game={one} now={NOW} />);
    expect(screen.getByRole('heading', { level: 2, name: 'FAQ' })).toBeTruthy();
    expect(screen.getByText('Is it free?')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3, name: 'Help' })).toBeNull();
    unmount();

    const two = publicGame({
      faqs: [
        { title: 'Help', faqs: [{ question: 'Is it free?', answerHtml: '<p>Yes.</p>' }] },
        { title: 'Saving', faqs: [{ question: 'Does it save?', answerHtml: '<p>Yes.</p>' }] },
      ],
    });
    render(<GameInfoPanel game={two} now={NOW} />);
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Help',
      'Saving',
    ]);
  });

  it('draws no FAQ block for a game without questions', () => {
    render(<GameInfoPanel game={publicGame({ faqs: [] })} now={NOW} />);
    expect(screen.queryByRole('heading', { name: 'FAQ' })).toBeNull();
  });
});
