import { screen, within } from '@testing-library/react';
import type { AdminGame, PermissionKey, PublishCheck } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameBuildsTab } from './game-builds-tab';
import { GameEditorShell } from './game-editor-shell';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
}));
vi.mock('../api/games.api', () => api);

/** Stands in for the upload widget: a button that reports a finished upload. */
vi.mock('@/components/upload/game-build-upload', () => ({
  GameBuildUpload: ({
    gameId,
    onUploaded,
  }: {
    gameId: string;
    onUploaded: (buildId: string | null) => void;
  }) => (
    <button
      type="button"
      onClick={() => {
        onUploaded('build-1');
      }}
    >
      Upload widget for {gameId}
    </button>
  ),
}));

async function renderTab(
  game: AdminGame,
  permissions: readonly PermissionKey[] = ['games.view', 'games.edit', 'builds.upload'],
): Promise<HTMLElement> {
  api.getGame.mockResolvedValue(game);
  renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={game.id}>
        <GameBuildsTab />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions },
  );
  return screen.findByRole('region', { name: 'Builds' });
}

function activeBuildText(region: HTMLElement): string | null | undefined {
  return within(region).getByText('Active build').nextElementSibling?.textContent;
}

beforeEach(() => {
  memoryRouter.reset('/games/g/builds');
  api.getGame.mockReset();
  api.getPublishCheck.mockReset().mockResolvedValue({ isReady: true, missing: [] });
});

describe('the Builds tab', () => {
  it('says there is no active build yet', async () => {
    const region = await renderTab(sampleAdminGame({ activeBuild: null }));
    expect(activeBuildText(region)).toBe('None yet');
  });

  it('names the active build’s version', async () => {
    const region = await renderTab(
      sampleAdminGame({
        activeBuild: {
          id: '01900000-0000-7000-8000-0000000000c1',
          versionNumber: 3,
          entryPoint: 'index.html',
          detectedGameType: 'PHASER',
          activatedAt: '2026-12-01T10:00:00.000Z',
        },
      }),
    );
    expect(activeBuildText(region)).toBe('Version 3');
  });

  it('offers the upload, and loads the game again once a build is uploaded', async () => {
    const game = sampleAdminGame();
    const region = await renderTab(game);
    const button = within(region).getByRole('button', { name: `Upload widget for ${game.id}` });
    const loads = api.getGame.mock.calls.length;
    button.click();
    await vi.waitFor(() => {
      expect(api.getGame.mock.calls.length).toBe(loads + 1);
    });
  });

  it('offers no upload without the Upload builds permission', async () => {
    const region = await renderTab(sampleAdminGame(), ['games.view', 'games.edit']);
    expect(within(region).queryByRole('button')).toBeNull();
    expect(
      within(region).getByText('Uploading a build needs the Upload builds permission.'),
    ).toBeDefined();
  });

  it('offers no upload for a game played from an external address', async () => {
    const region = await renderTab(sampleAdminGame({ integrationMethod: 'EXTERNAL_URL' }));
    expect(within(region).queryByRole('button')).toBeNull();
    expect(
      within(region).getByText(
        'This game plays from an external address, so it has no builds to upload.',
      ),
    ).toBeDefined();
  });

  it('offers no upload for a game in the bin', async () => {
    const region = await renderTab(sampleAdminGame({ deletedAt: '2026-12-10T10:00:00.000Z' }));
    expect(within(region).queryByRole('button')).toBeNull();
    expect(
      within(region).getByText(
        'This game is in the bin, so no build can be uploaded. Restore it first.',
      ),
    ).toBeDefined();
  });
});
