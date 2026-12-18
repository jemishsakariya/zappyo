import { screen } from '@testing-library/react';
import type { FrameHosting } from '@zappyo/game-adapters';
import {
  DEFAULT_RUNTIME_CONFIG,
  type AdminBuild,
  type AdminGame,
  type PreviewToken,
  type PublishCheck,
  type RuntimeConfig,
} from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminBuild } from '@/test/build-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameBuildPreviewTab } from './game-build-preview-tab';
import { GameEditorShell } from './game-editor-shell';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
  getRuntimeConfig: vi.fn<(gameId: string) => Promise<RuntimeConfig>>(),
}));
vi.mock('../api/games.api', () => api);

const builds = vi.hoisted(() => ({
  listBuilds: vi.fn(),
  getBuild: vi.fn<(gameId: string, buildId: string) => Promise<AdminBuild>>(),
  createPreviewToken: vi.fn<(gameId: string, buildId: string) => Promise<PreviewToken>>(),
  updateBuild: vi.fn(),
  retryBuild: vi.fn(),
  cancelBuild: vi.fn(),
}));
vi.mock('@/features/game-builds/api/builds.api', () => builds);

const GAME = sampleAdminGame();
const BUILD = sampleAdminBuild();
const HOSTING: FrameHosting = {
  gameDomain: 'play.zappyo.games',
  protocol: 'https',
  siteOrigin: 'https://admin.zappyo.games',
};
const URL_OF_PREVIEW = `https://preview-${GAME.gameKey}.play.zappyo.games/token-abcdefghijkl/${BUILD.id}/index.html`;

function renderTab(): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={GAME.id}>
        <GameBuildPreviewTab buildId={BUILD.id} hosting={HOSTING} />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions: ['games.view', 'games.preview'] },
  );
}

beforeEach(() => {
  memoryRouter.reset(`/games/${GAME.id}/builds/${BUILD.id}/preview`);
  api.getGame.mockReset().mockResolvedValue(GAME);
  api.getPublishCheck.mockReset().mockResolvedValue({ isReady: true, missing: [] });
  api.getRuntimeConfig.mockReset().mockResolvedValue({
    ...DEFAULT_RUNTIME_CONFIG,
    aspectRatio: '4:3',
    updatedAt: null,
  });
  builds.getBuild.mockReset().mockResolvedValue(BUILD);
  builds.createPreviewToken
    .mockReset()
    .mockResolvedValue({ url: URL_OF_PREVIEW, expiresAt: '2099-01-01T00:00:00.000Z' });
  vi.stubGlobal('matchMedia', (query: string) =>
    Object.assign(new EventTarget(), { matches: query === '(any-pointer: fine)', media: query }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the build preview in the game editor', () => {
  it('says under 768 px that a desktop is recommended, while it loads too (P8-AD-13)', async () => {
    api.getRuntimeConfig.mockReturnValue(new Promise(() => undefined));
    renderTab();
    const note = await screen.findByText('A desktop is recommended for this.');
    // Hidden from the `md` width (768 px) up by CSS alone.
    expect(note.closest('[role="note"]')?.classList.contains('md:hidden')).toBe(true);
  });

  it('shows the frame as a loading shape until the player settings arrive (P8-AD-08)', async () => {
    api.getRuntimeConfig.mockReturnValue(new Promise(() => undefined));
    renderTab();
    const region = (await screen.findByText('Loading the player settings')).closest('[aria-busy]');
    expect(region?.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText(/…$/)).toBeNull();
    expect(builds.createPreviewToken).not.toHaveBeenCalled();
  });

  it("plays this game's build with the game's player settings", async () => {
    const user = renderTab();
    await user.click(await screen.findByRole('button', { name: 'Play Car Racing' }));
    expect(api.getRuntimeConfig).toHaveBeenCalledWith(GAME.id, expect.any(AbortSignal));
    expect(builds.createPreviewToken).toHaveBeenCalledWith(GAME.id, BUILD.id);
    expect(document.querySelector('iframe')?.getAttribute('src')).toBe(URL_OF_PREVIEW);
    // The stage keeps the game's own shape from its player settings.
    expect(document.querySelector('[style*="aspect-ratio"]')?.getAttribute('style')).toContain(
      '4 / 3',
    );
  });

  it('shows player settings that cannot be read with Try again', async () => {
    api.getRuntimeConfig.mockRejectedValueOnce(
      new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'x', requestId: null }),
    );
    const user = renderTab();
    expect(await screen.findByText(/We could not load the game’s player settings/)).toBeTruthy();
    expect(builds.createPreviewToken).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Play Car Racing' })).toBeTruthy();
  });
});
