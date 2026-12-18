import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  AdminBuild,
  AdminBuildSummary,
  AdminGame,
  PaginationQuery,
  PermissionKey,
  PublishCheck,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminBuild } from '@/test/build-samples';
import { attributeOf } from '@/test/dom-text';
import { sampleAdminGame } from '@/test/game-samples';
import type { ListResult } from '@/services/api-client';
import { memoryRouter } from '@/test/memory-router';

import { GameBuildsTab } from './game-builds-tab';
import { GameEditorShell } from './game-editor-shell';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
}));
vi.mock('../api/games.api', () => api);

const builds = vi.hoisted(() => ({
  listBuilds:
    vi.fn<(gameId: string, params: PaginationQuery) => Promise<ListResult<AdminBuildSummary>>>(),
  getBuild: vi.fn<(gameId: string, buildId: string) => Promise<AdminBuild>>(),
  updateBuild: vi.fn(),
  retryBuild: vi.fn(),
  cancelBuild: vi.fn(),
  createPreviewToken: vi.fn(),
  activateBuild: vi.fn(),
  deleteBuild: vi.fn(),
}));
vi.mock('@/features/game-builds/api/builds.api', () => builds);

/** The history as the API answers it, newest first. */
function history(...items: AdminBuildSummary[]): ListResult<AdminBuildSummary> {
  return {
    data: items,
    meta: { page: 1, pageSize: 50, total: items.length, totalPages: items.length === 0 ? 0 : 1 },
  };
}

/** Stands in for the upload widget: a button that reports a finished upload. */
vi.mock('@/components/upload/game-build-upload', () => ({
  GameBuildUpload: ({
    gameId,
    onUploaded,
    limitsSettingsHref,
  }: {
    gameId: string;
    onUploaded: (buildId: string | null) => void;
    limitsSettingsHref: string | null;
  }) => (
    <button
      type="button"
      data-limits-settings-href={limitsSettingsHref ?? 'none'}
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
  builds.listBuilds.mockReset().mockResolvedValue(history());
  builds.getBuild.mockReset();
  builds.activateBuild.mockReset();
  builds.deleteBuild.mockReset();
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

  it('gives the upload the settings link only with the permission to change the limits', async () => {
    const game = sampleAdminGame();
    const uploadOf = async (permissions: readonly PermissionKey[]): Promise<HTMLElement> =>
      within(await renderTab(game, permissions)).getByRole('button', {
        name: `Upload widget for ${game.id}`,
      });

    const withSettings = await uploadOf(['games.view', 'builds.upload', 'settings.manage']);
    expect(attributeOf(withSettings, 'data-limits-settings-href')).toBe('/system/settings/uploads');
    cleanup();

    const withoutSettings = await uploadOf(['games.view', 'builds.upload']);
    expect(attributeOf(withoutSettings, 'data-limits-settings-href')).toBe('none');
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

  it('shows no build panel before the first upload', async () => {
    const region = await renderTab(sampleAdminGame());
    await vi.waitFor(() => {
      expect(builds.listBuilds).toHaveBeenCalledWith(
        sampleAdminGame().id,
        { page: 1, pageSize: 1 },
        expect.any(AbortSignal),
      );
    });
    expect(within(region).queryByRole('region', { name: /^Version / })).toBeNull();
  });

  it('shows the status of the newest build, with a link to its details', async () => {
    const game = sampleAdminGame();
    const newest = sampleAdminBuild({
      id: '01900000-0000-7000-8000-0000000000d2',
      versionNumber: 2,
    });
    builds.listBuilds.mockResolvedValue(history(newest, sampleAdminBuild()));
    builds.getBuild.mockResolvedValue(newest);
    const region = await renderTab(game);
    const panel = await within(region).findByRole('region', { name: 'Version 2' });
    expect(builds.getBuild).toHaveBeenCalledWith(game.id, newest.id, expect.any(AbortSignal));
    expect(
      attributeOf(within(panel).getByRole('link', { name: 'View the build’s details' }), 'href'),
    ).toBe(`/games/${game.id}/builds/${newest.id}`);
  });

  it('offers Preview on the newest ready build and in the history with games.preview', async () => {
    const game = sampleAdminGame();
    const ready = sampleAdminBuild();
    builds.listBuilds.mockResolvedValue(history(ready));
    builds.getBuild.mockResolvedValue(ready);
    const region = await renderTab(game, ['games.view', 'games.preview']);
    const panel = await within(region).findByRole('region', { name: 'Version 1' });
    const preview = `/games/${game.id}/builds/${ready.id}/preview`;
    expect(attributeOf(await within(panel).findByRole('link', { name: 'Preview' }), 'href')).toBe(
      preview,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Actions for Version 1' }));
    expect(attributeOf(screen.getByRole('menuitem', { name: 'Preview' }), 'href')).toBe(preview);
  });

  it('offers no Preview without games.preview', async () => {
    const ready = sampleAdminBuild();
    builds.listBuilds.mockResolvedValue(history(ready));
    builds.getBuild.mockResolvedValue(ready);
    const region = await renderTab(sampleAdminGame());
    await within(region).findByText('This version is ready.');
    expect(screen.queryByRole('link', { name: 'Preview' })).toBeNull();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Actions for Version 1' }));
    expect(screen.queryByRole('menuitem', { name: 'Preview' })).toBeNull();
  });

  it('follows the new build once an upload is complete', async () => {
    const game = sampleAdminGame();
    const uploaded = sampleAdminBuild({ status: 'QUEUED', processingStage: null });
    const region = await renderTab(game);
    builds.listBuilds.mockResolvedValue(history(uploaded));
    builds.getBuild.mockResolvedValue(uploaded);
    within(region)
      .getByRole('button', { name: `Upload widget for ${game.id}` })
      .click();
    expect(await within(region).findByRole('region', { name: 'Version 1' })).toBeDefined();
    expect(within(region).getByText('Waiting to be processed.')).toBeDefined();
  });

  it('does not count a new build that is already ready as one that ended on screen', async () => {
    const game = sampleAdminGame();
    const running = sampleAdminBuild({ status: 'PROCESSING', processingStage: 'STORE' });
    const uploaded = sampleAdminBuild({
      id: '01900000-0000-7000-8000-0000000000d2',
      versionNumber: 2,
    });
    builds.listBuilds.mockResolvedValue(history(running));
    builds.getBuild.mockImplementation((_gameId, buildId) =>
      Promise.resolve(buildId === uploaded.id ? uploaded : running),
    );
    const region = await renderTab(game);
    await within(region).findByText('Storing the files.');
    const loads = api.getGame.mock.calls.length;
    builds.listBuilds.mockResolvedValue(history(uploaded, running));
    within(region)
      .getByRole('button', { name: `Upload widget for ${game.id}` })
      .click();
    await within(region).findByRole('region', { name: 'Version 2' });
    await within(region).findByText('This version is ready.');
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    // Loaded again once, for the upload; the new panel did not see its build end.
    expect(api.getGame.mock.calls.length).toBe(loads + 1);
  });

  it('loads the game again when the build it shows ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const game = sampleAdminGame();
      const ready = sampleAdminBuild();
      builds.listBuilds.mockResolvedValue(history(ready));
      builds.getBuild
        .mockResolvedValueOnce(sampleAdminBuild({ status: 'PROCESSING', processingStage: 'STORE' }))
        .mockResolvedValue(ready);
      const region = await renderTab(game);
      await within(region).findByText('Storing the files.');
      const loads = api.getGame.mock.calls.length;
      await act(() => vi.advanceTimersByTimeAsync(2_100));
      await within(region).findByText('This version is ready.');
      await vi.waitFor(() => {
        expect(api.getGame.mock.calls.length).toBe(loads + 1);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers a failed build no actions when the game is in the bin', async () => {
    const failed = sampleAdminBuild({
      status: 'FAILED',
      errorCode: 'PROCESSING_ERROR',
      errorMessage: 'Oops.',
    });
    builds.listBuilds.mockResolvedValue(history(failed));
    builds.getBuild.mockResolvedValue(failed);
    const region = await renderTab(sampleAdminGame({ deletedAt: '2026-12-10T10:00:00.000Z' }));
    await within(region).findByText('This build could not be processed.');
    expect(within(region).queryByRole('button')).toBeNull();
  });

  it('gives the upload an anchor that “Upload a different build” goes to', async () => {
    const region = await renderTab(sampleAdminGame());
    expect(region.querySelector('#build-upload')?.textContent).toContain('Upload widget for');
  });

  it('makes a version live from the history, and reads the game again for its active build', async () => {
    const live = sampleAdminBuild({ isActive: true });
    const newer = sampleAdminBuild({
      id: '01900000-0000-7000-8000-0000000000c2',
      versionNumber: 2,
    });
    const liveRef = {
      id: live.id,
      versionNumber: 1,
      entryPoint: 'index.html',
      detectedGameType: 'HTML5' as const,
      activatedAt: '2026-12-01T10:00:00.000Z',
    };
    const game = sampleAdminGame({ activeBuild: liveRef });
    builds.listBuilds.mockResolvedValue(history(newer, live));
    builds.getBuild.mockResolvedValue(newer);
    builds.activateBuild.mockResolvedValue({
      gameId: game.id,
      activeBuildId: newer.id,
      previousBuildId: live.id,
    });
    const region = await renderTab(game, ['games.view', 'builds.activate', 'builds.delete']);
    expect(activeBuildText(region)).toBe('Version 1');
    api.getGame.mockResolvedValue({
      ...game,
      activeBuild: { ...liveRef, id: newer.id, versionNumber: 2 },
    });

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Actions for Version 2' }));
    // The live version has no Delete; this one has both.
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeTruthy();
    await user.click(screen.getByRole('menuitem', { name: 'Activate' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: `Make version 2 the live version of '${game.title}'?`,
    });
    await user.click(within(dialog).getByRole('button', { name: 'Make live' }));

    expect(builds.activateBuild).toHaveBeenCalledWith(game.id, newer.id);
    await vi.waitFor(() => {
      expect(activeBuildText(region)).toBe('Version 2');
    });
  });

  it('words an older version as a rollback from the game’s live version', async () => {
    const older = sampleAdminBuild();
    const live = sampleAdminBuild({
      id: '01900000-0000-7000-8000-0000000000c2',
      versionNumber: 2,
      isActive: true,
    });
    const game = sampleAdminGame({
      activeBuild: {
        id: live.id,
        versionNumber: 2,
        entryPoint: 'index.html',
        detectedGameType: 'HTML5',
        activatedAt: '2026-12-01T10:00:00.000Z',
      },
    });
    builds.listBuilds.mockResolvedValue(history(live, older));
    builds.getBuild.mockResolvedValue(live);
    await renderTab(game, ['games.view', 'builds.activate']);

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Actions for Version 1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Activate' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: `Roll back '${game.title}' to version 1?`,
    });
    expect(within(dialog).getByRole('button', { name: 'Roll back' })).toBeTruthy();
  });

  it.each([
    ['without the permissions', sampleAdminGame(), ['games.view']],
    [
      'for a game in the bin',
      sampleAdminGame({ deletedAt: '2026-12-11T10:00:00.000Z' }),
      ['games.view', 'builds.activate', 'builds.delete'],
    ],
  ] as const)('offers no Activate or Delete %s', async (_case, game, permissions) => {
    const ready = sampleAdminBuild();
    builds.listBuilds.mockResolvedValue(history(ready));
    builds.getBuild.mockResolvedValue(ready);
    await renderTab(game, permissions);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Actions for Version 1' }));
    expect(screen.getByRole('menuitem', { name: 'Open' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Activate' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
  });

  it('lists the version history below, from the first page', async () => {
    const game = sampleAdminGame();
    builds.listBuilds.mockResolvedValue(history(sampleAdminBuild({ isActive: true })));
    builds.getBuild.mockResolvedValue(sampleAdminBuild({ isActive: true }));
    await renderTab(game);
    const section = screen.getByRole('region', { name: 'Version history' });
    expect(await within(section).findByRole('link', { name: 'Version 1' })).toBeDefined();
    expect(within(section).getByText('Active')).toBeDefined();
    expect(builds.listBuilds).toHaveBeenCalledWith(
      game.id,
      { page: 1, pageSize: 24 },
      expect.any(AbortSignal),
    );
  });

  it('says a new upload leaves the live version running', async () => {
    const live = sampleAdminGame({
      status: 'PUBLISHED',
      activeBuild: {
        id: '01900000-0000-7000-8000-0000000000c1',
        versionNumber: 3,
        entryPoint: 'index.html',
        detectedGameType: 'PHASER',
        activatedAt: '2026-12-01T10:00:00.000Z',
      },
    });
    const region = await renderTab(live);
    expect(
      within(region).getByText(
        'The live version keeps running while a new one is uploaded and processed.',
      ),
    ).toBeDefined();
  });

  it('says nothing about a live version for a game that is not published', async () => {
    const region = await renderTab(
      sampleAdminGame({
        status: 'DRAFT',
        activeBuild: {
          id: '01900000-0000-7000-8000-0000000000c1',
          versionNumber: 3,
          entryPoint: 'index.html',
          detectedGameType: 'PHASER',
          activatedAt: '2026-12-01T10:00:00.000Z',
        },
      }),
    );
    expect(within(region).queryByText(/The live version keeps running/)).toBeNull();
  });
});
