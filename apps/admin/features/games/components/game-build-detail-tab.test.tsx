import { screen } from '@testing-library/react';
import type { AdminBuild, AdminGame, PermissionKey, PublishCheck } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminBuild } from '@/test/build-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameBuildDetailTab } from './game-build-detail-tab';
import { GameEditorShell } from './game-editor-shell';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
}));
vi.mock('../api/games.api', () => api);

const builds = vi.hoisted(() => ({
  listBuilds: vi.fn(),
  getBuild: vi.fn<(gameId: string, buildId: string) => Promise<AdminBuild>>(),
  updateBuild: vi.fn(),
  retryBuild: vi.fn(),
  cancelBuild: vi.fn(),
}));
vi.mock('@/features/game-builds/api/builds.api', () => builds);

const FAILED = sampleAdminBuild({
  status: 'FAILED',
  errorCode: 'PROCESSING_ERROR',
  errorMessage: 'Oops.',
});

async function renderPage(
  game: AdminGame,
  permissions: readonly PermissionKey[] = ['games.view', 'games.edit', 'builds.upload'],
): Promise<void> {
  api.getGame.mockResolvedValue(game);
  renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={game.id}>
        <GameBuildDetailTab buildId={FAILED.id} />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions },
  );
  await screen.findByText('This build could not be processed.');
}

async function renderReady(permissions: readonly PermissionKey[]): Promise<void> {
  const game = sampleAdminGame();
  api.getGame.mockResolvedValue(game);
  renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={game.id}>
        <GameBuildDetailTab buildId={FAILED.id} />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions },
  );
  await screen.findByText('This version is ready.');
}

beforeEach(() => {
  memoryRouter.reset(`/games/g/builds/${FAILED.id}`);
  api.getGame.mockReset();
  api.getPublishCheck.mockReset().mockResolvedValue({ isReady: true, missing: [] });
  builds.getBuild.mockReset().mockResolvedValue(FAILED);
});

describe('the build detail page in the game editor', () => {
  it('reads the build of this game', async () => {
    const game = sampleAdminGame();
    await renderPage(game);
    expect(builds.getBuild).toHaveBeenCalledWith(game.id, FAILED.id, expect.any(AbortSignal));
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDefined();
  });

  it('offers no change without the Upload builds permission', async () => {
    await renderPage(sampleAdminGame(), ['games.view', 'games.edit']);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('offers Preview of a ready build with the preview permission', async () => {
    builds.getBuild.mockResolvedValue(sampleAdminBuild({ id: FAILED.id }));
    await renderReady(['games.view', 'games.preview']);
    expect(screen.getByRole('link', { name: 'Preview' }).getAttribute('href')).toBe(
      `/games/${sampleAdminGame().id}/builds/${FAILED.id}/preview`,
    );
  });

  it('offers no Preview without the preview permission', async () => {
    builds.getBuild.mockResolvedValue(sampleAdminBuild({ id: FAILED.id }));
    await renderReady(['games.view', 'builds.upload']);
    expect(screen.queryByRole('link', { name: 'Preview' })).toBeNull();
  });

  it('offers no change for a game in the bin', async () => {
    await renderPage(sampleAdminGame({ deletedAt: '2026-12-10T10:00:00.000Z' }));
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
