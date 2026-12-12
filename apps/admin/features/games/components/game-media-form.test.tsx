import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminGame,
  AdminMediaAsset,
  ListMediaQuery,
  MediaAssetSummary,
  PermissionKey,
  PublishCheck,
  PutGameMediaBody,
} from '@zappyo/validation';
import type { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { summaryOf } from '@/components/pickers/media-picker';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { createQueryClient } from '@/services/query-client';
import { pageOf, renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { sampleMedia } from '@/test/media-samples';
import { memoryRouter } from '@/test/memory-router';

import { gameKeys } from '../api/games.queries';
import { GameEditorShell } from './game-editor-shell';
import { GameMediaFormSchema, GameMediaTab, screenshotsText } from './game-media-form';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
  putGameMedia: vi.fn<(gameId: string, body: PutGameMediaBody) => Promise<AdminGame>>(),
}));
vi.mock('../api/games.api', () => api);

const media = vi.hoisted(() => ({
  listMedia: vi.fn<(params: ListMediaQuery) => Promise<ListResult<AdminMediaAsset>>>(),
  getMediaAsset: vi.fn(),
  updateMediaAsset: vi.fn(),
  deleteMediaAsset: vi.fn(),
}));
vi.mock('@/components/media/media.api', () => media);

const GAME_ID = '01900000-0000-7000-8000-0000000000b1';

/** A library file: `big` is large enough for every role. */
function file(id: string, title: string, size: 'big' | 'small' = 'big'): AdminMediaAsset {
  return sampleMedia({
    id,
    title,
    altText: title,
    ...(size === 'big' ? { width: 1920, height: 1080 } : { width: 320, height: 240 }),
  });
}

const ICON = file('01900000-0000-7000-8000-0000000000c1', 'Car icon');
const SHOT_A = file('01900000-0000-7000-8000-0000000000c2', 'Start line');
const SHOT_B = file('01900000-0000-7000-8000-0000000000c3', 'Finish line');
const SOCIAL = file('01900000-0000-7000-8000-0000000000c4', 'Share card');
const TINY = file('01900000-0000-7000-8000-0000000000c5', 'Tiny cover', 'small');
const NEW_SHOT = file('01900000-0000-7000-8000-0000000000c6', 'Pit stop');

const GAME = sampleAdminGame({
  id: GAME_ID,
  updatedAt: '2026-12-01T10:00:00.000Z',
  media: [
    { role: 'ICON', sortOrder: 0, asset: summaryOf(ICON) },
    { role: 'SCREENSHOT', sortOrder: 0, asset: summaryOf(SHOT_A) },
    { role: 'SCREENSHOT', sortOrder: 1, asset: summaryOf(SHOT_B) },
    { role: 'SOCIAL', sortOrder: 0, asset: summaryOf(SOCIAL) },
  ],
});

function apiError(status: number, code: ApiError['code'], message = 'No.'): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-4' });
}

/** The game the API answers after a save: the body's images, a new version. */
function savedFrom(body: PutGameMediaBody, updatedAt = '2026-12-02T10:00:00.000Z'): AdminGame {
  const library = new Map(
    [ICON, SHOT_A, SHOT_B, SOCIAL, TINY, NEW_SHOT].map((asset) => [asset.id, summaryOf(asset)]),
  );
  let screenshot = 0;
  return {
    ...GAME,
    updatedAt,
    media: body.items.flatMap((item) => {
      const asset = library.get(item.mediaAssetId);
      return asset === undefined
        ? []
        : [
            {
              role: item.role,
              sortOrder: item.role === 'SCREENSHOT' ? screenshot++ : 0,
              asset,
            },
          ];
    }),
  };
}

function renderTab(
  permissions: readonly PermissionKey[] = ['games.view', 'games.edit'],
  client: QueryClient = createQueryClient(),
): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={GAME_ID}>
        <GameMediaTab />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions, client },
  );
}

async function openForm(): Promise<HTMLElement> {
  return screen.findByRole('form', { name: 'Media' });
}

function imageGroup(label: string): HTMLElement {
  return screen.getByRole('group', { name: label });
}

/** The screenshot rows by name, in order. */
function screenshotNames(): string[] {
  const list = screen.queryByRole('list', { name: 'Screenshots' });
  return list === null
    ? []
    : within(list)
        .getAllByRole('listitem')
        .map((row) => within(row).getAllByRole('img')[0]?.getAttribute('alt') ?? '');
}

function lastBody(): PutGameMediaBody {
  const body = api.putGameMedia.mock.lastCall?.[1];
  if (body === undefined) {
    throw new Error('Nothing was saved.');
  }
  return body;
}

/** Chooses a library file in the open picker dialog. */
async function pick(user: ReturnType<typeof renderInPanel>, title: string): Promise<void> {
  const picker = await screen.findByRole('dialog');
  const grid = await within(picker).findByRole('list', { name: 'Media files' });
  await user.click(within(grid).getByRole('button', { name: `Choose ${title}` }));
  await user.click(within(picker).getByRole('button', { name: 'Use this file' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

beforeEach(() => {
  memoryRouter.reset(`/games/${GAME_ID}/media`);
  for (const mock of [...Object.values(api), ...Object.values(media)]) {
    mock.mockReset();
  }
  api.getGame.mockResolvedValue(GAME);
  api.getPublishCheck.mockResolvedValue({ isReady: false, missing: ['thumbnail'] });
  api.putGameMedia.mockImplementation((_gameId, body) => Promise.resolve(savedFrom(body)));
  media.listMedia.mockResolvedValue(pageOf([ICON, SHOT_A, TINY, NEW_SHOT]));
  toast.clear();
});

describe('the Media tab', () => {
  it('shows each image with the size it needs, and the screenshots in order', async () => {
    renderTab();
    await openForm();
    expect(within(imageGroup('Icon')).getByRole('img', { name: 'Car icon' })).toBeDefined();
    expect(
      within(imageGroup('Icon')).getByText(
        "A square image, at least 512 × 512 pixels. Shown beside the game's name and on its player. Needed to publish.",
      ),
    ).toBeDefined();
    for (const label of ['Thumbnail', 'Featured image', 'Banner', 'Preview']) {
      expect(within(imageGroup(label)).getByText('No image chosen.'), label).toBeDefined();
      expect(within(imageGroup(label)).getByText(/at least .* pixels\./), label).toBeDefined();
    }
    expect(
      within(imageGroup('Preview')).getByText(/An animated GIF in the 4:3 shape of the thumbnail/),
    ).toBeDefined();
    expect(screenshotNames()).toEqual(['Start line', 'Finish line']);
    const screenshots = imageGroup('Screenshots');
    expect(within(screenshots).getByText('Screenshot 1')).toBeDefined();
    expect(within(screenshots).getAllByText('1,920 × 1,080 pixels')).toHaveLength(2);
    expect(within(screenshots).getByText('2 of 20')).toBeDefined();
    // The thumbnail is missing, so the tab carries the warning dot.
    expect(
      await screen.findByRole('link', { name: 'Media (missing required information)' }),
    ).toBeDefined();
  });

  it('saves a new screenshot order, from the version it loaded, keeping the social image', async () => {
    const user = renderTab();
    await openForm();
    await user.click(screen.getByRole('button', { name: 'Move Screenshot 1 down' }));
    expect(screenshotNames()).toEqual(['Finish line', 'Start line']);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Images saved')).toBeDefined();
    expect(api.putGameMedia).toHaveBeenCalledWith(GAME_ID, {
      items: [
        { role: 'ICON', mediaAssetId: ICON.id },
        { role: 'SCREENSHOT', mediaAssetId: SHOT_B.id },
        { role: 'SCREENSHOT', mediaAssetId: SHOT_A.id },
        { role: 'SOCIAL', mediaAssetId: SOCIAL.id },
      ],
      updatedAt: '2026-12-01T10:00:00.000Z',
    });
    expect(screenshotNames()).toEqual(['Finish line', 'Start line']);
    expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(true);

    // The next save starts from the version this one made.
    await user.click(screen.getByRole('button', { name: 'Move Screenshot 2 up' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.putGameMedia).toHaveBeenCalledTimes(2);
    });
    expect(lastBody().updatedAt).toBe('2026-12-02T10:00:00.000Z');
  });

  it('updates the checklist after removing an image', async () => {
    const client = createQueryClient();
    const user = renderTab(undefined, client);
    await openForm();
    api.getPublishCheck.mockResolvedValue({ isReady: false, missing: ['icon', 'thumbnail'] });
    await user.click(screen.getByRole('button', { name: 'Remove Icon' }));
    expect(within(imageGroup('Icon')).getByText('No image chosen.')).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.putGameMedia).toHaveBeenCalledTimes(1);
    });
    expect(lastBody().items.some((item) => item.role === 'ICON')).toBe(false);
    // The header reads the checklist again: the game now misses its icon as well.
    await waitFor(() => {
      expect(api.getPublishCheck).toHaveBeenCalledTimes(2);
    });
    expect(client.getQueryData(gameKeys.publishCheck(GAME_ID))).toEqual({
      isReady: false,
      missing: ['icon', 'thumbnail'],
    });
    expect(client.getQueryData<AdminGame>(gameKeys.detail(GAME_ID))?.updatedAt).toBe(
      '2026-12-02T10:00:00.000Z',
    );
  });

  it('chooses images from the library, and warns when one is too small', async () => {
    const user = renderTab();
    await openForm();
    await user.click(screen.getByRole('button', { name: 'Choose Thumbnail' }));
    const picker = await screen.findByRole('dialog', { name: 'Choose thumbnail' });
    await within(picker).findByRole('list', { name: 'Media files' });
    expect(media.listMedia).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'READY', kind: 'IMAGE' }),
      expect.anything(),
    );
    await pick(user, 'Tiny cover');
    expect(
      within(imageGroup('Thumbnail')).getByText(
        'This image is 320 × 240 pixels, smaller than advised: it may look blurred.',
      ),
    ).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Choose Preview' }));
    await screen.findByRole('dialog', { name: 'Choose preview' });
    await waitFor(() => {
      expect(media.listMedia).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'GIF' }),
        expect.anything(),
      );
    });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getByRole('button', { name: 'Add screenshot' }));
    expect(await screen.findByRole('dialog', { name: 'Add screenshot' })).toBeDefined();
    await waitFor(() => {
      expect(media.listMedia).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'IMAGE' }),
        expect.anything(),
      );
    });
    await pick(user, 'Pit stop');
    expect(screenshotNames()).toEqual(['Start line', 'Finish line', 'Pit stop']);
    expect(screen.getByText('3 of 20')).toBeDefined();

    // A screenshot smaller than advised is warned about in its row.
    await user.click(screen.getByRole('button', { name: 'Add screenshot' }));
    await pick(user, 'Tiny cover');
    const rows = within(screen.getByRole('list', { name: 'Screenshots' })).getAllByRole('listitem');
    const [, , pitStop, tiny] = rows;
    if (rows.length !== 4 || pitStop === undefined || tiny === undefined) {
      throw new Error('Expected four screenshot rows.');
    }
    expect(within(tiny).getByText(/smaller than advised/)).toBeDefined();
    expect(within(pitStop).queryByText(/smaller than advised/)).toBeNull();

    // A screenshot already in the list is not added twice.
    await user.click(screen.getByRole('button', { name: 'Add screenshot' }));
    await pick(user, 'Start line');
    expect(
      screen.getByText('That image is already one of the screenshots.').getAttribute('role'),
    ).toBe('status');
    expect(screenshotNames()).toEqual(['Start line', 'Finish line', 'Pit stop', 'Tiny cover']);

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.putGameMedia).toHaveBeenCalledTimes(1);
    });
    expect(lastBody().items).toEqual([
      { role: 'ICON', mediaAssetId: ICON.id },
      { role: 'THUMBNAIL', mediaAssetId: TINY.id },
      { role: 'SCREENSHOT', mediaAssetId: SHOT_A.id },
      { role: 'SCREENSHOT', mediaAssetId: SHOT_B.id },
      { role: 'SCREENSHOT', mediaAssetId: NEW_SHOT.id },
      { role: 'SCREENSHOT', mediaAssetId: TINY.id },
      { role: 'SOCIAL', mediaAssetId: SOCIAL.id },
    ]);
  });

  it('shows the images as the API answered them after a save', async () => {
    // Meanwhile another admin gave the icon a new description: the answer has it.
    api.putGameMedia.mockImplementation((_gameId, body) => {
      const saved = savedFrom(body);
      return Promise.resolve({
        ...saved,
        media: saved.media.map((item) =>
          item.role === 'ICON'
            ? { ...item, asset: { ...item.asset, altText: 'Red car icon' } }
            : item,
        ),
      });
    });
    const user = renderTab();
    await openForm();
    await user.click(screen.getByRole('button', { name: 'Move Screenshot 1 down' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Images saved')).toBeDefined();
    expect(within(imageGroup('Icon')).getByRole('img').getAttribute('alt')).toBe('Red car icon');
    expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(true);
  });

  it('says at once when a changed list holds more than 20 screenshots', async () => {
    // The API keeps games to 20; one with more (made before a lower limit, say) must not save as it is.
    const many = Array.from({ length: 21 }, (_, index) =>
      summaryOf(
        file(
          `01900000-0000-7000-8000-0000000002${String(index).padStart(2, '0')}`,
          `Shot ${String(index + 1)}`,
        ),
      ),
    );
    api.getGame.mockResolvedValue({
      ...GAME,
      media: many.map((asset, index) => ({ role: 'SCREENSHOT', sortOrder: index, asset })),
    });
    const user = renderTab();
    await openForm();
    expect(screen.queryByText('Use at most 20 screenshots.')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Move Screenshot 1 down' }));
    expect(await screen.findByText('Use at most 20 screenshots.')).toBeDefined();
  });

  it('removes a screenshot and puts focus on Add, which comes back once the list is not full', async () => {
    const full = Array.from({ length: 20 }, (_, index) =>
      summaryOf(
        file(
          `01900000-0000-7000-8000-0000000001${String(index).padStart(2, '0')}`,
          `Shot ${String(index + 1)}`,
        ),
      ),
    );
    api.getGame.mockResolvedValue({
      ...GAME,
      media: full.map((asset, index) => ({ role: 'SCREENSHOT', sortOrder: index, asset })),
    });
    const user = renderTab();
    await openForm();
    expect(screen.getByText('20 of 20')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Add screenshot' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Remove Screenshot 3' }));
    expect(screenshotNames()).toHaveLength(19);
    expect(screenshotNames()[2]).toBe('Shot 4');
    expect(screen.getByText('19 of 20')).toBeDefined();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add screenshot' }));
    });
  });

  it('opens the stale dialog on 409, names the changes, and loads the latest images', async () => {
    api.putGameMedia.mockRejectedValueOnce(apiError(409, 'STALE_UPDATE', 'Changed meanwhile.'));
    // As in the panel, the loaded game stays fresh for a while: the reload must read it again anyway.
    const client = createQueryClient();
    client.setQueryDefaults(gameKeys.all, { staleTime: 60_000 });
    const user = renderTab(undefined, client);
    await openForm();
    await user.click(screen.getByRole('button', { name: 'Remove Icon' }));
    await user.click(screen.getByRole('button', { name: 'Move Screenshot 1 down' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const dialog = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    expect(within(dialog).getByText('Icon:')).toBeDefined();
    expect(within(dialog).getByText('(empty)')).toBeDefined();
    expect(within(dialog).getByText('Screenshots:')).toBeDefined();
    expect(within(dialog).getByText('2 screenshots')).toBeDefined();

    const latest: AdminGame = {
      ...GAME,
      updatedAt: '2026-12-03T10:00:00.000Z',
      media: [{ role: 'SCREENSHOT', sortOrder: 0, asset: summaryOf(NEW_SHOT) }],
    };
    api.getGame.mockResolvedValue(latest);
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(screenshotNames()).toEqual(['Pit stop']);
    });
    expect(within(imageGroup('Icon')).getByText('No image chosen.')).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Choose Icon' }));
    await pick(user, 'Car icon');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.putGameMedia).toHaveBeenCalledTimes(2);
    });
    // The save starts from the latest version, and no longer sends the social image it had.
    expect(lastBody()).toEqual({
      items: [
        { role: 'ICON', mediaAssetId: ICON.id },
        { role: 'SCREENSHOT', mediaAssetId: NEW_SHOT.id },
      ],
      updatedAt: '2026-12-03T10:00:00.000Z',
    });
  });

  it('shows the images without buttons or Save to an admin who may only view games', async () => {
    renderTab(['games.view']);
    await openForm();
    expect(within(imageGroup('Icon')).getByRole('img', { name: 'Car icon' })).toBeDefined();
    expect(screenshotNames()).toEqual(['Start line', 'Finish line']);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(within(screen.getByRole('form', { name: 'Media' })).queryAllByRole('button')).toEqual(
      [],
    );
  });

  it('shows a game in the bin read only, even to an admin who may edit games', async () => {
    api.getGame.mockResolvedValue({ ...GAME, deletedAt: '2026-12-05T10:00:00.000Z' });
    renderTab();
    await openForm();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove Icon' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add screenshot' })).toBeNull();
  });
});

describe('GameMediaFormSchema', () => {
  it('takes at most 20 screenshots', () => {
    const values = (count: number) => ({
      ICON: null,
      THUMBNAIL: null,
      FEATURED: null,
      BANNER: null,
      PREVIEW_VIDEO: null,
      screenshots: Array.from({ length: count }, (): MediaAssetSummary => summaryOf(SHOT_A)),
    });
    expect(GameMediaFormSchema.safeParse(values(20)).success).toBe(true);
    expect(GameMediaFormSchema.safeParse(values(21)).error?.issues[0]?.message).toBe(
      'Use at most 20 screenshots.',
    );
  });
});

describe('screenshotsText', () => {
  it('counts the screenshots for the stale dialog', () => {
    expect(screenshotsText([])).toBe('(empty)');
    expect(screenshotsText([summaryOf(SHOT_A)])).toBe('1 screenshot');
    expect(screenshotsText([summaryOf(SHOT_A), summaryOf(SHOT_B)])).toBe('2 screenshots');
    expect(screenshotsText(null)).toBeUndefined();
  });
});
