import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminMediaAsset,
  AdminMediaAssetDetail,
  ListMediaQuery,
  UpdateMediaAssetBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ImageUploadProps } from '@/components/upload';
import { ApiError } from '@/services/api-error';
import type { ListResult } from '@/services/api-client';
import { pageOf, renderInPanel } from '@/test/admin-users-samples';
import { sampleMedia, sampleMediaDetail } from '@/test/media-samples';
import { memoryRouter } from '@/test/memory-router';

import { MediaScreen } from './media-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listMedia: vi.fn<(params: ListMediaQuery) => Promise<ListResult<AdminMediaAsset>>>(),
  getMediaAsset: vi.fn<(id: string) => Promise<AdminMediaAssetDetail>>(),
  updateMediaAsset:
    vi.fn<(id: string, body: UpdateMediaAssetBody) => Promise<AdminMediaAssetDetail>>(),
  deleteMediaAsset: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('@/components/media/media.api', () => api);

// The real widget is tested on its own; here a button stands in for a finished upload.
vi.mock('@/components/upload', () => ({
  ImageUpload: ({ label, onChange }: ImageUploadProps): JSX.Element => (
    <button
      type="button"
      onClick={() => {
        onChange({
          mediaAssetId: 'media-new',
          url: 'https://assets.example.test/new.webp',
          altText: '',
        });
      }}
    >
      {label}
    </button>
  ),
}));

const ROCKET = sampleMedia();
const BOAT = sampleMedia({ id: 'media-2', title: 'Boat' });

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<MediaScreen />, { permissions: ['media.manage'] });
}

beforeEach(() => {
  memoryRouter.reset('/media');
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.getMediaAsset.mockImplementation((id) => Promise.resolve(sampleMediaDetail({ id })));
});

describe('the media library', () => {
  it('shows a loading state, then the files', async () => {
    api.listMedia.mockResolvedValue(pageOf([ROCKET, BOAT]));
    renderScreen();
    expect(screen.getByText('Loading the media').getAttribute('role')).toBe('status');
    const grid = await screen.findByRole('list', { name: 'Media files' });
    expect(
      within(grid)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Open Rocket', 'Open Boat']);
    expect(api.listMedia).toHaveBeenCalledWith(
      { page: 1, pageSize: 24, sort: '-createdAt' },
      expect.any(AbortSignal),
    );
    expect(screen.getByText('1–2 of 2')).toBeDefined();
  });

  it('says when the library is empty', async () => {
    api.listMedia.mockResolvedValue(pageOf([]));
    renderScreen();
    expect(await screen.findByRole('heading', { name: 'No media yet' })).toBeDefined();
  });

  it('says when nothing matches, and clears the filters', async () => {
    memoryRouter.reset('/media?q=zebra&kind=GIF');
    api.listMedia.mockResolvedValue(pageOf([]));
    const user = renderScreen();
    expect(
      await screen.findByRole('heading', { name: 'No media match these filters' }),
    ).toBeDefined();
    expect(api.listMedia).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'zebra', kind: 'GIF' }),
      expect.any(AbortSignal),
    );
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(memoryRouter.current()).toBe('/media');
  });

  it('shows a load error with Retry', async () => {
    api.listMedia.mockRejectedValueOnce(
      new ApiError({
        status: 500,
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong on our side. Please try again.',
        requestId: 'req-9',
      }),
    );
    api.listMedia.mockResolvedValueOnce(pageOf([ROCKET]));
    const user = renderScreen();
    expect(
      await screen.findByRole('heading', { name: 'We could not load the media' }),
    ).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Open Rocket' })).toBeDefined();
  });

  it('keeps the type and status filters in the URL', async () => {
    api.listMedia.mockResolvedValue(pageOf([ROCKET]));
    const user = renderScreen();
    await screen.findByRole('button', { name: 'Open Rocket' });
    await user.selectOptions(screen.getByLabelText('Type'), 'GIF');
    expect(memoryRouter.current()).toBe('/media?kind=GIF');
    await user.selectOptions(screen.getByLabelText('Status'), 'FAILED');
    expect(memoryRouter.current()).toBe('/media?kind=GIF&status=FAILED');
    await waitFor(() => {
      expect(api.listMedia).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'GIF', status: 'FAILED' }),
        expect.any(AbortSignal),
      );
    });
  });

  it('opens a file’s details from the grid and closes them', async () => {
    api.listMedia.mockResolvedValue(pageOf([ROCKET]));
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Open Rocket' }));
    const panel = await screen.findByRole('dialog', { name: 'Rocket' });
    expect(within(panel).getByText('rocket.png')).toBeDefined();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('opens the details of a new upload and loads the list again', async () => {
    api.listMedia.mockResolvedValue(pageOf([ROCKET]));
    const user = renderScreen();
    await screen.findByRole('button', { name: 'Open Rocket' });
    const calls = api.listMedia.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Upload an image' }));
    expect(await screen.findByText('Image uploaded')).toBeDefined();
    expect(await screen.findByRole('dialog')).toBeDefined();
    expect(api.getMediaAsset).toHaveBeenCalledWith('media-new', expect.any(AbortSignal));
    await waitFor(() => {
      expect(api.listMedia.mock.calls.length).toBeGreaterThan(calls);
    });
  });
});
