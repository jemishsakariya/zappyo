import { screen, waitFor, within } from '@testing-library/react';
import type { AdminSeoSettings, SaveAdminSeoSettingsBody, SitemapIndex } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleSeoSettings } from '@/test/seo-samples';

import { RobotsScreen } from './robots-screen';

const api = vi.hoisted(() => ({
  getSeoMetadata: vi.fn(),
  saveSeoMetadata: vi.fn(),
  getSeoSettings: vi.fn<() => Promise<AdminSeoSettings>>(),
  saveSeoSettings: vi.fn<(body: SaveAdminSeoSettingsBody) => Promise<AdminSeoSettings>>(),
  getSitemapStatus: vi.fn<() => Promise<SitemapIndex>>(),
}));
vi.mock('../api/seo.api', () => api);

const SAVED_AT = '2026-12-16T10:00:00.000Z';

function sitemapIndex(games: number): SitemapIndex {
  return {
    sitemaps: [
      { type: 'static', count: 7, pages: 1, lastModified: null },
      { type: 'games', count: games, pages: Math.ceil(games / 5000), lastModified: SAVED_AT },
      { type: 'categories', count: 4, pages: 1, lastModified: SAVED_AT },
      { type: 'tags', count: 0, pages: 0, lastModified: null },
      { type: 'collections', count: 1, pages: 1, lastModified: SAVED_AT },
      { type: 'pages', count: 0, pages: 0, lastModified: null },
      { type: 'blog', count: 0, pages: 0, lastModified: null },
    ],
  };
}

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<RobotsScreen />, { permissions: ['seo.manage'] });
}

const form = () => screen.getByRole('form', { name: 'Robots rules' });
const rulesBox = () => within(form()).getByRole('textbox', { name: /Your own rules/ });
const preview = () => screen.getByTestId('robots-preview').textContent;

async function replaceRules(user: ReturnType<typeof renderInPanel>, text: string): Promise<void> {
  await user.clear(rulesBox());
  await user.type(rulesBox(), text);
}

beforeEach(() => {
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.getSeoSettings.mockResolvedValue(
    sampleSeoSettings({
      values: { ...sampleSeoSettings().values, robotsDisallowedPaths: ['/old-section/'] },
    }),
  );
  api.saveSeoSettings.mockImplementation((body) =>
    Promise.resolve(sampleSeoSettings({ values: body.values, updatedAt: SAVED_AT })),
  );
  api.getSitemapStatus.mockResolvedValue(sitemapIndex(1234));
});

describe('the robots rules', () => {
  it('shows the saved rules and the final file, which follows what is typed', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Robots rules' });
    expect(rulesBox()).toHaveProperty('value', 'Disallow: /old-section/');
    expect(preview()).toContain('User-agent: *\nAllow: /\nDisallow: /favorites');
    expect(preview()).toContain('Disallow: /preview/\nDisallow: /old-section/\n\nSitemap: ');
    expect(preview()).toMatch(/Sitemap: https:\/\/site\.example\.test\/sitemap\.xml$/);

    await user.type(rulesBox(), '\nDisallow: /beta/\nDisallow: /account');
    expect(preview()).toContain('Disallow: /old-section/\nDisallow: /beta/\n');
    // A path the website already disallows is not written twice.
    expect(preview().match(/Disallow: \/account\n/g)).toHaveLength(1);
  });

  it('flags a wrong line with its number, before sending anything', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Robots rules' });
    await replaceRules(
      user,
      'Disallow: /ok/\nUser-agent: Googlebot\nDisallow: old\n\nDisallow: /ok/',
    );
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(
        'Line 2: write each rule as Disallow: /path. Rules apply to every search engine.',
      ),
    ).toBeDefined();
    expect(api.saveSeoSettings).not.toHaveBeenCalled();
    await replaceRules(user, 'Disallow: /ok/\nDisallow: old');
    expect(
      await screen.findByText('Line 2: use a path that starts with /, such as /old-section/.'),
    ).toBeDefined();
    await replaceRules(user, 'Disallow: /ok/\n\nDisallow: /ok/');
    expect(await screen.findByText('Line 3: /ok/ is there twice.')).toBeDefined();
  });

  it('saves the whole group with the new paths and the updatedAt it loaded', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Robots rules' });
    await user.type(rulesBox(), '\ndisallow: /beta/');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.saveSeoSettings).toHaveBeenCalledTimes(1);
    });
    const body = api.saveSeoSettings.mock.calls[0]?.[0];
    expect(body).toEqual({
      values: { ...sampleSeoSettings().values, robotsDisallowedPaths: ['/old-section/', '/beta/'] },
      updatedAt: '2026-12-10T10:00:00.000Z',
    });
    await waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toContain(
        'Robots rules saved. The website updates within a few seconds.',
      );
    });
    expect(rulesBox()).toHaveProperty('value', 'Disallow: /old-section/\nDisallow: /beta/');
  });

  it('asks for the typed word before blocking the whole site, and keeps the change when cancelled', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'Robots rules' });
    await user.type(rulesBox(), '\nDisallow: /');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Block the whole site for search engines?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(api.saveSeoSettings).not.toHaveBeenCalled();
    expect(rulesBox()).toHaveProperty('value', 'Disallow: /old-section/\nDisallow: /');
    expect(within(form()).queryByRole('alert')).toBeNull();
    expect(currentToasts()).toEqual([]);

    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    const again = await screen.findByRole('alertdialog', {
      name: 'Block the whole site for search engines?',
    });
    const confirm = within(again).getByRole('button', { name: 'Block the whole site' });
    expect(confirm).toHaveProperty('disabled', true);
    await user.type(within(again).getByLabelText('Type "BLOCK" to confirm'), 'BLOCK');
    await user.click(confirm);
    await waitFor(() => {
      expect(api.saveSeoSettings).toHaveBeenCalledTimes(1);
    });
    expect(api.saveSeoSettings.mock.calls[0]?.[0].values.robotsDisallowedPaths).toEqual([
      '/old-section/',
      '/',
    ]);
  });

  it('shows the indexing rules with a link to change the minimums', async () => {
    renderScreen();
    const rules = await screen.findByRole('region', { name: 'Indexing rules' });
    expect(
      within(rules).getByText(
        'Category pages are listed from 1 public game, tag pages from 1 public game.',
      ),
    ).toBeDefined();
    expect(
      within(rules)
        .getByRole('link', { name: 'Change the minimum games in the SEO settings' })
        .getAttribute('href'),
    ).toBe('/seo/settings');
  });
});

describe('the sitemap status', () => {
  it('shows each sitemap’s addresses, files and latest change, and checks again on demand', async () => {
    const user = renderScreen();
    const sitemap = await screen.findByRole('region', { name: 'Sitemap' });
    const games = (await within(sitemap).findByRole('rowheader', { name: 'Games' })).closest('tr');
    if (games === null) {
      throw new Error('No games row.');
    }
    expect(within(games).getByText('1,234')).toBeDefined();
    expect(within(games).getByText('16 Dec 2026')).toBeDefined();
    expect(screen.getByTestId('sitemap-total').textContent).toBe('1,246 addresses in all.');

    api.getSitemapStatus.mockResolvedValue(sitemapIndex(1300));
    const checkAgain = within(sitemap).getByRole('button', { name: 'Check the sitemap again' });
    // Its name is its visible text (axe: label-content-name-mismatch).
    expect(checkAgain.textContent).toBe('Check the sitemap again');
    await user.click(checkAgain);
    await waitFor(() => {
      expect(screen.getByTestId('sitemap-total').textContent).toBe('1,312 addresses in all.');
    });
  });

  it('offers a retry when the status cannot be read', async () => {
    api.getSitemapStatus.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-5' }),
    );
    renderScreen();
    const sitemap = await screen.findByRole('region', { name: 'Sitemap' });
    expect(await within(sitemap).findByRole('button', { name: /Try again/ })).toBeDefined();
  });
});
