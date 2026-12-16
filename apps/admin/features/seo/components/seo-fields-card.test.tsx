import { cleanup, screen, waitFor, within } from '@testing-library/react';
import type {
  AdminSeoMetadata,
  MediaAssetSummary,
  PermissionKey,
  SaveSeoMetadataBody,
  SeoMetadataTarget,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { MediaFieldProps } from '@/components/pickers/media-picker';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { samplePublicSeo, sampleSeoMetadata } from '@/test/seo-samples';

import { SeoFieldsCard } from './seo-fields-card';

const api = vi.hoisted(() => ({
  getSeoMetadata: vi.fn<(target: SeoMetadataTarget, id: string) => Promise<AdminSeoMetadata>>(),
  saveSeoMetadata:
    vi.fn<
      (
        target: SeoMetadataTarget,
        id: string,
        body: SaveSeoMetadataBody,
      ) => Promise<AdminSeoMetadata>
    >(),
}));
vi.mock('../api/seo.api', () => api);

const PICKED: MediaAssetSummary = {
  id: '01900000-0000-7000-8000-0000000000aa',
  kind: 'IMAGE',
  status: 'READY',
  url: 'https://assets.example.test/media/aa/1200.webp',
  width: 1200,
  height: 630,
  altText: 'A red car',
};

// The real picker is tested on its own; here a plain stand-in holds the value.
vi.mock('@/components/pickers/media-picker', () => ({
  MediaField: ({ label, value, onChange, readOnly }: MediaFieldProps): JSX.Element => (
    <div role="group" aria-label={label}>
      <span>{value === null ? 'No file' : value.altText}</span>
      {readOnly === true ? null : (
        <button
          type="button"
          onClick={() => {
            onChange(PICKED);
          }}
        >
          Choose {label}
        </button>
      )}
    </div>
  ),
}));

const SAVED_AT = '2026-12-16T10:00:00.000Z';

function renderCard({
  target = 'game',
  permissions = ['games.view', 'games.edit'],
  readOnly,
}: {
  target?: SeoMetadataTarget;
  permissions?: readonly PermissionKey[];
  readOnly?: boolean;
} = {}): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <SeoFieldsCard target={target} entityId="game-1" readOnly={readOnly} isOnWebsite />,
    { permissions },
  );
}

function previewPart(testId: string): string {
  return screen.getByTestId(testId).textContent;
}

beforeEach(() => {
  cleanup();
  toast.clear();
  api.getSeoMetadata.mockReset().mockResolvedValue(sampleSeoMetadata());
  api.saveSeoMetadata.mockReset().mockImplementation((_target, _id, body) =>
    Promise.resolve(
      sampleSeoMetadata({
        metaTitle: body.metaTitle,
        isIndexable: body.isIndexable ?? true,
        updatedAt: SAVED_AT,
      }),
    ),
  );
});

describe('the SEO fields card', () => {
  it('counts the characters of the title and description and warns past the advised length', async () => {
    const user = renderCard();
    const title = await screen.findByLabelText('Meta title');
    expect(screen.getByText('0 of 60 characters')).toBeDefined();
    await user.type(title, 'Car Racing: the fastest free racing game in your web browser now');
    const count = screen.getByText('64 of 60 characters (longer than advised)');
    expect(count.className).toContain('text-warning');
    await user.type(screen.getByLabelText('Meta description'), 'Short.');
    expect(screen.getByText('6 of 155 characters')).toBeDefined();
  });

  it('shows the API’s advice about the saved values', async () => {
    api.getSeoMetadata.mockResolvedValue(
      sampleSeoMetadata({
        warnings: [
          {
            code: 'DESCRIPTION_TOO_SHORT',
            message: 'The description has 12 characters; aim for at least 50.',
          },
        ],
      }),
    );
    renderCard();
    const advice = await screen.findByRole('list', { name: 'SEO advice' });
    expect(advice.textContent).toContain('aim for at least 50');
  });

  it('says under each empty box which default the page uses', async () => {
    renderCard();
    await screen.findByLabelText('Meta title');
    expect(
      screen.getByText(
        'Left empty, the page uses: “Car Racing | Zappyo” The whole title: no template is added to it.',
      ),
    ).toBeDefined();
    expect(
      screen.getByText(
        'Left empty, the page uses: “Race fast cars through the city and beat the clock in this free browser game.”',
      ),
    ).toBeDefined();
    expect(
      screen.getByText(
        'Only when another page is the main copy of this one. Left empty, the page uses: “/games/car-racing”',
      ),
    ).toBeDefined();
  });

  it('previews the template’s title while the box is empty, and the typed title once there is one', async () => {
    api.getSeoMetadata.mockResolvedValue(
      sampleSeoMetadata({
        // The settings' game template is "Play {title} free — {siteName}".
        defaults: samplePublicSeo({ title: 'Play Car Racing free — Zappyo' }),
      }),
    );
    const user = renderCard();
    const title = await screen.findByLabelText('Meta title');
    expect(previewPart('search-preview-title')).toBe('Play Car Racing free — Zappyo');
    expect(previewPart('search-preview-url')).toBe('https://site.example.test/games/car-racing');
    await user.type(title, 'Race now');
    expect(previewPart('search-preview-title')).toBe('Race now');
    await user.clear(title);
    expect(previewPart('search-preview-title')).toBe('Play Car Racing free — Zappyo');
  });

  it('cuts a long title in the preview as search results do', async () => {
    const user = renderCard();
    await user.type(await screen.findByLabelText('Meta title'), 'A'.repeat(70));
    expect(previewPart('search-preview-title')).toBe(`${'A'.repeat(59)}…`);
  });

  it('saves the fields, the index switch, the social image and the structured data', async () => {
    const user = renderCard();
    await user.type(await screen.findByLabelText('Meta title'), '  Race now ');
    await user.click(screen.getByRole('switch', { name: 'Search engines may list this page' }));
    await user.click(screen.getByRole('button', { name: 'Choose Social image' }));
    await user.click(screen.getByLabelText('Players’ rating (AggregateRating)'));
    await user.click(screen.getByRole('button', { name: 'Save SEO' }));
    await waitFor(() => {
      expect(api.saveSeoMetadata).toHaveBeenCalledWith('game', 'game-1', {
        metaTitle: 'Race now',
        metaDescription: null,
        canonicalPath: null,
        ogTitle: null,
        ogDescription: null,
        ogImageMediaId: null,
        structuredData: { disabledTypes: ['AggregateRating'] },
        isIndexable: false,
        socialImageMediaId: PICKED.id,
        updatedAt: null,
      });
    });
    await waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toContain(
        'SEO saved. The website updates within a few seconds.',
      );
    });
  });

  it('refuses a canonical address that is not a path on the site', async () => {
    const user = renderCard();
    await user.type(await screen.findByLabelText('Canonical address'), 'https://other.example');
    await user.click(screen.getByRole('button', { name: 'Save SEO' }));
    expect(
      await screen.findByText(
        'Use a path on this site that starts with /, such as /games/my-game.',
      ),
    ).toBeDefined();
    expect(api.saveSeoMetadata).not.toHaveBeenCalled();
  });

  it('offers only the structured data and fields of its kind of page', async () => {
    renderCard({ target: 'tag', permissions: ['tags.manage'] });
    await screen.findByLabelText('Meta title');
    const structured = screen.getByRole('region', { name: 'Structured data' });
    expect(
      within(structured)
        .getAllByRole('checkbox')
        .map((box) => box.id),
    ).toEqual([expect.stringContaining('BreadcrumbList')]);
    expect(screen.queryByRole('group', { name: 'Social image' })).toBeNull();
  });

  it('has no index switch for a fixed page, which is always indexable', async () => {
    const user = renderCard({ target: 'static-route', permissions: ['seo.manage'] });
    await user.type(await screen.findByLabelText('Meta title'), 'Games');
    expect(screen.queryByRole('switch')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save SEO' }));
    await waitFor(() => {
      expect(api.saveSeoMetadata).toHaveBeenCalled();
    });
    const body = api.saveSeoMetadata.mock.calls[0]?.[2];
    expect(body).not.toHaveProperty('isIndexable');
    expect(body).not.toHaveProperty('socialImageMediaId');
  });

  it('saves with seo.manage alone', async () => {
    const user = renderCard({ permissions: ['games.view', 'seo.manage'] });
    await user.type(await screen.findByLabelText('Meta title'), 'Race now');
    expect(screen.getByRole('button', { name: 'Save SEO' })).toHaveProperty('disabled', false);
  });

  it('reads nothing and says why without seo.manage or the item’s edit permission', () => {
    renderCard({ permissions: ['games.view'] });
    expect(
      screen.getByText('The SEO fields need the SEO permission or the right to edit this item.'),
    ).toBeDefined();
    expect(api.getSeoMetadata).not.toHaveBeenCalled();
  });

  it('is read only when its host says so', async () => {
    renderCard({ readOnly: true });
    expect((await screen.findByLabelText('Meta title')).hasAttribute('readonly')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save SEO' })).toBeNull();
  });

  it('opens the stale-update dialog when someone else saved first', async () => {
    api.saveSeoMetadata.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'STALE_UPDATE',
        message: 'Someone else saved these SEO fields.',
        requestId: 'req-1',
      }),
    );
    const user = renderCard();
    await user.type(await screen.findByLabelText('Meta title'), 'Race now');
    await user.click(screen.getByRole('button', { name: 'Save SEO' }));
    expect(await screen.findByText('Someone else saved this while you were editing')).toBeDefined();
  });

  it('shows a failed load with Try again', async () => {
    api.getSeoMetadata.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Boom', requestId: 'req-2' }),
    );
    renderCard();
    expect(await screen.findByText('We could not load the SEO fields')).toBeDefined();
  });
});
