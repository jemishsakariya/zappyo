import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminSeoSettings,
  MediaAssetSummary,
  SaveAdminSeoSettingsBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { MediaFieldProps } from '@/components/pickers/media-picker';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleSeoMetadata, sampleSeoSettings } from '@/test/seo-samples';

import { seoKeys } from '../api/seo.queries';
import { SeoSettingsScreen } from './seo-settings-screen';

const api = vi.hoisted(() => ({
  getSeoMetadata: vi.fn(),
  saveSeoMetadata: vi.fn(),
  getSeoSettings: vi.fn<() => Promise<AdminSeoSettings>>(),
  saveSeoSettings: vi.fn<(body: SaveAdminSeoSettingsBody) => Promise<AdminSeoSettings>>(),
}));
vi.mock('../api/seo.api', () => api);

const PICKED: MediaAssetSummary = {
  id: '01900000-0000-7000-8000-0000000000bb',
  kind: 'IMAGE',
  status: 'READY',
  url: 'https://assets.example.test/media/bb/1200.webp',
  width: 1200,
  height: 630,
  altText: 'The Zappyo logo on a dark background',
};

// The real picker is tested on its own; here a plain stand-in holds the value.
vi.mock('@/components/pickers/media-picker', () => ({
  MediaField: ({ label, value, onChange, error }: MediaFieldProps): JSX.Element => (
    <div role="group" aria-label={label}>
      <span>{value === null ? 'No file' : value.altText}</span>
      {error === undefined ? null : <span>{error}</span>}
      <button
        type="button"
        onClick={() => {
          onChange(PICKED);
        }}
      >
        Choose {label}
      </button>
    </div>
  ),
}));

const SAVED_AT = '2026-12-16T10:00:00.000Z';

function renderScreen(client?: QueryClient): ReturnType<typeof renderInPanel> {
  return renderInPanel(<SeoSettingsScreen />, {
    permissions: ['seo.manage'],
    ...(client === undefined ? {} : { client }),
  });
}

const form = () => screen.getByRole('form', { name: 'SEO settings' });
const box = (name: RegExp) => within(form()).getByRole('textbox', { name });
const saveButton = () => within(form()).getByRole('button', { name: 'Save' });

beforeEach(() => {
  toast.clear();
  api.getSeoSettings.mockReset().mockResolvedValue(
    sampleSeoSettings({
      values: {
        ...sampleSeoSettings().values,
        robotsDisallowedPaths: ['/old-section/'],
        trustedLinkHosts: ['partner.example'],
      },
    }),
  );
  api.saveSeoSettings.mockReset().mockImplementation((body) =>
    Promise.resolve(
      sampleSeoSettings({
        values: body.values,
        defaultSocialImage: body.values.defaultSocialImageMediaId === null ? null : PICKED,
        updatedAt: SAVED_AT,
      }),
    ),
  );
});

describe('the SEO settings screen', () => {
  it('shows each title template with its filled example and a game page preview', async () => {
    renderScreen();
    await screen.findByRole('form', { name: 'SEO settings' });
    expect(box(/^Game pages title/)).toHaveProperty('value', '{title} | {siteName}');
    expect(screen.getByTestId('template-example-game').textContent).toBe(
      'Example: Car Racing | Zappyo',
    );
    expect(screen.getByTestId('template-example-home').textContent).toBe(
      'Example: Zappyo: Free games in your browser',
    );
    const preview = screen.getByRole('figure', { name: 'A game page in search results' });
    expect(within(preview).getByTestId('search-preview-url').textContent).toBe(
      'https://site.example.test/games/car-racing',
    );
    expect(within(preview).getByTestId('search-preview-description').textContent).toBe(
      'Free games in your browser',
    );
    expect(box(/^Trusted link hosts/)).toHaveProperty('value', 'partner.example');
  });

  it('changes the example and the search preview as a template is typed', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'SEO settings' });
    await user.clear(box(/^Game pages title/));
    await user.type(box(/^Game pages title/), 'Play {{title} free on {{siteName}');
    expect(screen.getByTestId('template-example-game').textContent).toBe(
      'Example: Play Car Racing free on Zappyo',
    );
    const preview = screen.getByRole('figure', { name: 'A game page in search results' });
    expect(within(preview).getByTestId('search-preview-title').textContent).toBe(
      'Play Car Racing free on Zappyo',
    );
  });

  it('refuses a page template without the title placeholder, but not on the homepage', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'SEO settings' });
    await user.clear(box(/^Category pages title/));
    await user.type(box(/^Category pages title/), 'Games | {{siteName}');
    await user.clear(box(/^Homepage title/));
    await user.type(box(/^Homepage title/), '{{siteName}');
    await user.click(saveButton());
    expect(
      await screen.findByText('Add {title}, or every page of this kind gets the same title.'),
    ).toBeTruthy();
    expect(screen.getAllByText(/Add \{title\}/)).toHaveLength(1);
    expect(api.saveSeoSettings).not.toHaveBeenCalled();
  });

  it('refuses an unknown variable, a verification meta tag and an address with a path', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'SEO settings' });
    await user.clear(box(/^Tag pages title/));
    await user.type(box(/^Tag pages title/), '{{name} | {{siteName}');
    await user.type(box(/^Google Search Console code/), '<meta name="google" content="abc">');
    await user.type(box(/^Canonical address of the website/), 'https://zappyo.games/games');
    await user.type(box(/^Trusted link hosts/), '\nhttps://bad.example/x');
    await user.click(saveButton());
    expect(
      await screen.findByText('Use only {title}, {siteName} and {tagline} in braces.'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Paste only the Google code (letters, digits, - and _), without the meta tag around it.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Use the address only, such as https://zappyo.games, without a path or a / at the end.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Line 2: use a host name such as partner.example, without https:// or a path.',
      ),
    ).toBeTruthy();
    expect(api.saveSeoSettings).not.toHaveBeenCalled();
  });

  it('saves the whole group with the image id, the loaded robots paths and updatedAt', async () => {
    const user = renderScreen();
    await screen.findByRole('form', { name: 'SEO settings' });
    await user.type(box(/^Google Search Console code/), 'abc-123_XYZ');
    await user.type(box(/^Trusted link hosts/), '\nNews.Example');
    await user.click(screen.getByRole('button', { name: 'Choose Default image when shared' }));
    await user.click(saveButton());
    await waitFor(() => {
      expect(api.saveSeoSettings).toHaveBeenCalledTimes(1);
    });
    const body = api.saveSeoSettings.mock.calls[0]?.[0];
    expect(body?.updatedAt).toBe('2026-12-10T10:00:00.000Z');
    expect(body?.values).toMatchObject({
      googleSiteVerification: 'abc-123_XYZ',
      trustedLinkHosts: ['partner.example', 'news.example'],
      defaultSocialImageMediaId: PICKED.id,
      canonicalOrigin: null,
      robotsDisallowedPaths: ['/old-section/'],
      categoryMinGamesToIndex: 1,
    });
    expect(body?.values).not.toHaveProperty('defaultSocialImageKey');
    await waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toContain(
        'SEO settings saved. The website updates within a few seconds.',
      );
    });

    // The next save starts from the saved version.
    await user.type(box(/^Bing Webmaster Tools code/), 'bing1');
    await user.click(saveButton());
    await waitFor(() => {
      expect(api.saveSeoSettings).toHaveBeenCalledTimes(2);
    });
    expect(api.saveSeoSettings.mock.calls[1]?.[0].updatedAt).toBe(SAVED_AT);
  });

  it('makes every SEO card read its fields again after a save, as the templates feed them', async () => {
    const client = new QueryClient();
    client.setQueryData(seoKeys.metadata('game', 'game-1'), sampleSeoMetadata());
    const user = renderScreen(client);
    await screen.findByRole('form', { name: 'SEO settings' });
    await user.type(box(/^Bing Webmaster Tools code/), 'bing1');
    await user.click(saveButton());
    await waitFor(() => {
      expect(client.getQueryState(seoKeys.metadata('game', 'game-1'))?.isInvalidated).toBe(true);
    });
  });

  it('puts the API’s refusal of the image on the image field', async () => {
    api.saveSeoSettings.mockRejectedValueOnce(
      new ApiError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'Some SEO fields are not valid.',
        requestId: 'req-1',
        details: [
          {
            path: 'values.defaultSocialImageMediaId',
            message: 'Choose a processed image from the media library.',
          },
        ],
      }),
    );
    const user = renderScreen();
    await screen.findByRole('form', { name: 'SEO settings' });
    await user.click(screen.getByRole('button', { name: 'Choose Default image when shared' }));
    await user.click(saveButton());
    const field = screen.getByRole('group', { name: 'Default image when shared' });
    expect(
      await within(field).findByText('Choose a processed image from the media library.'),
    ).toBeTruthy();
  });

  it('offers a retry when the settings cannot be read', async () => {
    api.getSeoSettings
      .mockReset()
      .mockRejectedValue(
        new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-2' }),
      );
    renderScreen();
    expect(await screen.findByRole('button', { name: /Try again/ })).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'SEO settings' })).toBeNull();
  });
});
