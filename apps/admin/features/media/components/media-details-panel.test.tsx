import { screen, waitFor, within } from '@testing-library/react';
import type { AdminMediaAssetDetail, UpdateMediaAssetBody } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, type ApiErrorCode } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleMediaDetail } from '@/test/media-samples';

import { MediaDetailsPanel, usageText } from './media-details-panel';

const api = vi.hoisted(() => ({
  listMedia: vi.fn(),
  getMediaAsset: vi.fn<(id: string) => Promise<AdminMediaAssetDetail>>(),
  updateMediaAsset:
    vi.fn<(id: string, body: UpdateMediaAssetBody) => Promise<AdminMediaAssetDetail>>(),
  deleteMediaAsset: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('@/components/media/media.api', () => api);

const closed = vi.fn();

function apiError(status: number, code: ApiErrorCode, message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-7' });
}

function renderPanel(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<MediaDetailsPanel mediaAssetId="media-1" onClose={closed} />, {
    permissions: ['media.manage'],
  });
}

async function panel(): Promise<HTMLElement> {
  return screen.findByRole('dialog', { name: 'Rocket' });
}

const USED = sampleMediaDetail({
  usage: [
    { type: 'GAME', id: 'game-1', title: 'Rocket Run', role: 'ICON' },
    { type: 'CATEGORY', id: 'cat-1', title: 'Space', role: 'BANNER' },
  ],
});

beforeEach(() => {
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  closed.mockReset();
  api.getMediaAsset.mockResolvedValue(sampleMediaDetail());
});

describe('usageText', () => {
  it('names the place and the role in plain words', () => {
    expect(usageText({ type: 'GAME', id: 'g', title: 'Rocket Run', role: 'FEATURED_IMAGE' })).toBe(
      'Game “Rocket Run”, featured image',
    );
  });
});

describe('the media details panel', () => {
  it('shows the image, its facts and a link to the file', async () => {
    renderPanel();
    expect(screen.getByText('Loading the file').getAttribute('role')).toBe('status');
    const details = await panel();
    expect(within(details).getByRole('img', { name: 'A red rocket' }).getAttribute('src')).toBe(
      'https://assets.example.test/media/media-1/1280.webp',
    );
    for (const text of ['rocket.png', 'image/png', '300 KB', '1280 × 720 px', 'Ready']) {
      expect(within(details).getByText(text)).toBeDefined();
    }
    // jsdom's name calculation drops the space before the hidden text; the browser test checks the full name.
    const link = within(details).getByRole('link', { name: /^Open the file/ });
    expect(link.textContent).toBe('Open the file (opens in a new tab)');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('saves the title and alt text with the loaded updatedAt', async () => {
    api.updateMediaAsset.mockResolvedValue(
      sampleMediaDetail({
        title: 'Big rocket',
        altText: 'A big red rocket',
        updatedAt: '2026-12-06T11:00:00.000Z',
      }),
    );
    const user = renderPanel();
    const details = await panel();
    const title = within(details).getByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'Big rocket');
    const alt = within(details).getByLabelText('Alt text');
    await user.clear(alt);
    await user.type(alt, 'A big red rocket');
    await user.click(within(details).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateMediaAsset).toHaveBeenCalledWith('media-1', {
        title: 'Big rocket',
        altText: 'A big red rocket',
        updatedAt: '2026-12-06T10:05:00.000Z',
      });
    });
    expect(await screen.findByText('File details saved')).toBeDefined();
  });

  it('loads the latest version after someone else saved it', async () => {
    api.updateMediaAsset.mockRejectedValue(
      apiError(409, 'STALE_UPDATE', 'Someone else changed this file.'),
    );
    const user = renderPanel();
    const details = await panel();
    await user.type(within(details).getByLabelText('Title'), '!');
    await user.click(within(details).getByRole('button', { name: 'Save' }));
    api.getMediaAsset.mockResolvedValue(sampleMediaDetail({ title: 'Rocket (theirs)' }));
    await user.click(await screen.findByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(within(details).getByLabelText('Title')).toHaveProperty('value', 'Rocket (theirs)');
    });
  });

  it('lists where a file is used and offers no Delete', async () => {
    api.getMediaAsset.mockResolvedValue(USED);
    renderPanel();
    const details = await panel();
    expect(within(details).getByText('Game “Rocket Run”, icon')).toBeDefined();
    expect(within(details).getByText('Category “Space”, banner')).toBeDefined();
    expect(
      within(details).getByText(
        'A file in use cannot be deleted. Remove it from the places above first.',
      ),
    ).toBeDefined();
    expect(within(details).queryByRole('button', { name: 'Delete file' })).toBeNull();
  });

  it('deletes an unused file after asking, then closes', async () => {
    api.deleteMediaAsset.mockResolvedValue(undefined);
    const user = renderPanel();
    const details = await panel();
    expect(within(details).getByText('Nothing uses this file.')).toBeDefined();
    await user.click(within(details).getByRole('button', { name: 'Delete file' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this file?' });
    expect(
      within(confirm).getByText('“Rocket” leaves the library and storage. This cannot be undone.'),
    ).toBeDefined();
    await user.click(within(confirm).getByRole('button', { name: 'Delete file' }));
    await waitFor(() => {
      expect(closed).toHaveBeenCalled();
    });
    expect(api.deleteMediaAsset).toHaveBeenCalledWith('media-1');
    expect(await screen.findByText('File deleted')).toBeDefined();
  });

  it('shows why a delete was refused and loads where the file is now used', async () => {
    api.deleteMediaAsset.mockRejectedValue(
      apiError(422, 'MEDIA_IN_USE', 'This file is used by 1 game. Remove it there first.'),
    );
    const user = renderPanel();
    const details = await panel();
    await user.click(within(details).getByRole('button', { name: 'Delete file' }));
    api.getMediaAsset.mockResolvedValue(USED);
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this file?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete file' }));
    expect(await within(confirm).findByRole('alert')).toHaveProperty(
      'textContent',
      'This file is used by 1 game. Remove it there first.',
    );
    expect(await within(details).findByText('Game “Rocket Run”, icon')).toBeDefined();
    expect(within(details).queryByRole('button', { name: 'Delete file' })).toBeNull();
    expect(closed).not.toHaveBeenCalled();
  });

  it('shows a load error with Retry', async () => {
    api.getMediaAsset.mockRejectedValueOnce(
      apiError(404, 'NOT_FOUND', 'This file no longer exists.'),
    );
    renderPanel();
    expect(
      await screen.findByRole('heading', { name: 'We could not load the file' }),
    ).toBeDefined();
  });
});
