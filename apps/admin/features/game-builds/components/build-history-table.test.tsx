import { act, screen, within } from '@testing-library/react';
import type { ActivateBuildResult, AdminBuildSummary, PaginationQuery } from '@zappyo/validation';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import type { ListResult } from '@/services/api-client';
import { pageOf, renderInPanel } from '@/test/admin-users-samples';
import { BUILD_GAME_ID, sampleAdminBuild } from '@/test/build-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { memoryRouter } from '@/test/memory-router';

import { BuildHistoryTable, type BuildHistoryTableProps } from './build-history-table';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listBuilds:
    vi.fn<(gameId: string, params: PaginationQuery) => Promise<ListResult<AdminBuildSummary>>>(),
  getBuild: vi.fn(),
  updateBuild: vi.fn(),
  retryBuild: vi.fn(),
  cancelBuild: vi.fn(),
  createPreviewToken: vi.fn(),
  activateBuild: vi.fn<(gameId: string, buildId: string) => Promise<ActivateBuildResult>>(),
  deleteBuild: vi.fn<(gameId: string, buildId: string) => Promise<void>>(),
}));
vi.mock('../api/builds.api', () => api);

const V3 = sampleAdminBuild({
  id: '01900000-0000-7000-8000-0000000000d3',
  versionNumber: 3,
  status: 'PROCESSING',
  processingStage: 'EXTRACT',
  totalSizeBytes: null,
  uploadedBy: null,
  createdAt: '2026-12-11T09:30:00.000Z',
});
const V2 = sampleAdminBuild({
  id: '01900000-0000-7000-8000-0000000000d2',
  versionNumber: 2,
  isActive: true,
  versionNote: 'Fixes the jump.',
});
const V1 = sampleAdminBuild({ filesDeletedAt: '2026-12-11T09:00:00.000Z' });
/** Ready, its files kept, not live: it can be made live and deleted. */
const V4 = sampleAdminBuild({ id: '01900000-0000-7000-8000-0000000000d4', versionNumber: 4 });
const V1_KEPT = { ...V1, filesDeletedAt: null };
const SHOWN_ACTIVE = { id: V2.id, versionNumber: 2 };

function table(props: Partial<BuildHistoryTableProps> = {}): JSX.Element {
  return (
    <BuildHistoryTable
      gameId={BUILD_GAME_ID}
      gameTitle="Car Racing"
      activeBuild={SHOWN_ACTIVE}
      canPreview={false}
      canActivate={false}
      canDelete={false}
      {...props}
    />
  );
}

async function openMenu(
  user: ReturnType<typeof renderInPanel>,
  versionNumber: number,
): Promise<void> {
  const name = `Version ${String(versionNumber)}`;
  await screen.findByRole('link', { name });
  await user.click(screen.getByRole('button', { name: `Actions for ${name}` }));
}

function activeTagIn(version: string): boolean {
  return within(rowOf(version)).queryByText('Active') !== null;
}

function rowOf(version: string): HTMLElement {
  const row = screen.getByRole('link', { name: version }).closest('tr');
  if (row === null) {
    throw new Error(`No row for ${version}.`);
  }
  return row;
}

function cellsOf(version: string): string[] {
  return within(rowOf(version))
    .getAllByRole('cell')
    .map((cell) => textOf(cell));
}

beforeEach(() => {
  memoryRouter.reset(`/games/${BUILD_GAME_ID}/builds`);
  api.listBuilds.mockReset();
  api.activateBuild.mockReset();
  api.deleteBuild.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  toast.clear();
});

describe('the version history', () => {
  it('lists every version with its status, size, uploader and date, the live one tagged', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V2, V1]));
    renderInPanel(table());
    await screen.findByRole('link', { name: 'Version 2' });
    expect(api.listBuilds).toHaveBeenCalledWith(
      BUILD_GAME_ID,
      { page: 1, pageSize: 24 },
      expect.any(AbortSignal),
    );
    expect(cellsOf('Version 2').slice(0, 5)).toEqual([
      'Version 2ActiveFixes the jump.',
      'Ready',
      '2.5 MB',
      'Asha Admin',
      '10 Dec 2026, 10:00',
    ]);
    expect(attributeOf(screen.getByRole('link', { name: 'Version 2' }), 'href')).toBe(
      `/games/${BUILD_GAME_ID}/builds/${V2.id}`,
    );
    expect(cellsOf('Version 1').slice(0, 2)).toEqual(['Version 1', 'Files deleted']);
  });

  it('shows what is not known yet about a build on its way', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V3]));
    renderInPanel(table());
    await screen.findByRole('link', { name: 'Version 3' });
    expect(cellsOf('Version 3').slice(0, 5)).toEqual([
      'Version 3',
      'Processing',
      '—',
      'Unknown',
      '11 Dec 2026, 09:30',
    ]);
  });

  it('reads the page in the address', async () => {
    memoryRouter.reset(`/games/${BUILD_GAME_ID}/builds?page=2`);
    api.listBuilds.mockResolvedValue(pageOf([V1]));
    renderInPanel(table());
    await screen.findByRole('link', { name: 'Version 1' });
    expect(api.listBuilds).toHaveBeenCalledWith(
      BUILD_GAME_ID,
      { page: 2, pageSize: 24 },
      expect.any(AbortSignal),
    );
  });

  it('keeps a page on screen while the next one loads', async () => {
    api.listBuilds
      .mockResolvedValueOnce({
        data: [V2],
        meta: { page: 1, pageSize: 24, total: 25, totalPages: 2 },
      })
      .mockReturnValue(new Promise(() => undefined));
    const user = renderInPanel(table());
    await screen.findByRole('link', { name: 'Version 2' });
    await user.click(
      within(screen.getByRole('navigation', { name: 'Pagination' })).getByRole('button', {
        name: /Next/,
      }),
    );
    await vi.waitFor(() => {
      expect(api.listBuilds).toHaveBeenLastCalledWith(
        BUILD_GAME_ID,
        { page: 2, pageSize: 24 },
        expect.any(AbortSignal),
      );
    });
    expect(screen.getByRole('link', { name: 'Version 2' })).toBeTruthy();
    expect(screen.queryByText('Loading the version history')).toBeNull();
  });

  it('shows a note only for a version that has one', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V1]));
    renderInPanel(table());
    const link = await screen.findByRole('link', { name: 'Version 1' });
    expect(link.closest('td')?.querySelectorAll('span.text-meta')).toHaveLength(0);
  });

  it('opens a version from its row menu', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V2]));
    const user = renderInPanel(table());
    await screen.findByRole('link', { name: 'Version 2' });
    await user.click(screen.getByRole('button', { name: 'Actions for Version 2' }));
    expect(attributeOf(screen.getByRole('menuitem', { name: 'Open' }), 'href')).toBe(
      `/games/${BUILD_GAME_ID}/builds/${V2.id}`,
    );
  });

  it('offers Preview, as a full page load, for a ready version with its files', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V2]));
    const user = renderInPanel(table({ canPreview: true }));
    await screen.findByRole('link', { name: 'Version 2' });
    await user.click(screen.getByRole('button', { name: 'Actions for Version 2' }));
    const preview = screen.getByRole('menuitem', { name: 'Preview' });
    expect(attributeOf(preview, 'href')).toBe(`/games/${BUILD_GAME_ID}/builds/${V2.id}/preview`);
    // A plain link: the preview's security policy comes with a page load, not a route change.
    expect(preview.tagName).toBe('A');
  });

  it.each([
    ['a version on its way', V3, true],
    ['a version whose files were deleted', V1, true],
    ['a failed version', { ...V2, status: 'FAILED' as const }, true],
    ['a version without a start file', { ...V2, entryPoint: null }, true],
    ['a ready version, for an admin who may not preview', V2, false],
  ])('offers no Preview for %s', async (_case, build, canPreview) => {
    api.listBuilds.mockResolvedValue(pageOf([build]));
    const name = `Version ${String(build.versionNumber)}`;
    const user = renderInPanel(table({ canPreview }));
    await screen.findByRole('link', { name });
    await user.click(screen.getByRole('button', { name: `Actions for ${name}` }));
    expect(screen.getByRole('menuitem', { name: 'Open' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Preview' })).toBeNull();
  });

  it('reads the page again while a build on it is on its way, and stops once all have ended', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.listBuilds
      .mockResolvedValueOnce(pageOf([V3, V2]))
      .mockResolvedValue(pageOf([{ ...V3, status: 'READY' }, V2]));
    renderInPanel(table());
    await screen.findByText('Processing');
    await act(() => vi.advanceTimersByTimeAsync(4_000));
    expect(api.listBuilds).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(1_500));
    expect(api.listBuilds).toHaveBeenCalledTimes(2);
    expect(cellsOf('Version 3')[1]).toBe('Ready');
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(api.listBuilds).toHaveBeenCalledTimes(2);
  });

  it('does not read a page again when every build on it has ended', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.listBuilds.mockResolvedValue(pageOf([V2, V1]));
    renderInPanel(table());
    await screen.findByRole('link', { name: 'Version 2' });
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(api.listBuilds).toHaveBeenCalledOnce();
  });

  it('says when there is no version yet', async () => {
    api.listBuilds.mockResolvedValue(pageOf([]));
    renderInPanel(table());
    expect(await screen.findByText('No versions yet')).toBeTruthy();
    expect(
      screen.getByText('Each uploaded build becomes a version here, newest first.'),
    ).toBeTruthy();
  });

  it('says when the history cannot be loaded', async () => {
    api.listBuilds.mockRejectedValue(new Error('offline'));
    renderInPanel(table());
    expect(await screen.findByText('We could not load the version history')).toBeTruthy();
  });
});

describe('making a version live', () => {
  it.each([
    ['the live version', V2, true],
    ['a version on its way', V3, true],
    ['a version whose files were deleted', V1, true],
    ['a failed version', { ...V4, status: 'FAILED' as const }, true],
    ['a ready version, for an admin who may not activate', V4, false],
  ])('offers no Activate for %s', async (_case, build, canActivate) => {
    api.listBuilds.mockResolvedValue(pageOf([build]));
    const user = renderInPanel(table({ canActivate }));
    await openMenu(user, build.versionNumber);
    expect(screen.getByRole('menuitem', { name: 'Open' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Activate' })).toBeNull();
  });

  it('asks first, makes a newer version live, and moves the Active tag at once', async () => {
    api.listBuilds
      .mockResolvedValueOnce(pageOf([V4, V2]))
      .mockReturnValue(new Promise(() => undefined));
    api.activateBuild.mockResolvedValue({
      gameId: BUILD_GAME_ID,
      activeBuildId: V4.id,
      previousBuildId: V2.id,
    });
    const changed = vi.fn();
    const user = renderInPanel(table({ canActivate: true, onActiveBuildChanged: changed }));
    await openMenu(user, 4);
    await user.click(screen.getByRole('menuitem', { name: 'Activate' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(textOf(within(dialog).getByRole('heading'))).toBe(
      "Make version 4 the live version of 'Car Racing'?",
    );
    expect(textOf(dialog)).toContain('Players will get it on their next load.');
    expect(api.activateBuild).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Make live' }));

    expect(await screen.findByText('Version 4 is now live.')).toBeTruthy();
    expect(api.activateBuild).toHaveBeenCalledWith(BUILD_GAME_ID, V4.id);
    expect(changed).toHaveBeenCalledOnce();
    // The history is being read again (it never answers here): the tag moved without it.
    expect(api.listBuilds).toHaveBeenCalledTimes(2);
    expect(activeTagIn('Version 4')).toBe(true);
    expect(activeTagIn('Version 2')).toBe(false);
  });

  it('words an older version as a rollback', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V2, V1_KEPT]));
    api.activateBuild.mockResolvedValue({
      gameId: BUILD_GAME_ID,
      activeBuildId: V1.id,
      previousBuildId: V2.id,
    });
    const user = renderInPanel(table({ canActivate: true }));
    await openMenu(user, 1);
    await user.click(screen.getByRole('menuitem', { name: 'Activate' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(textOf(within(dialog).getByRole('heading'))).toBe(
      "Roll back 'Car Racing' to version 1?",
    );
    expect(textOf(dialog)).toContain('The newer versions stay in the history.');
    await user.click(within(dialog).getByRole('button', { name: 'Roll back' }));
    expect(await screen.findByText('Version 1 is now live.')).toBeTruthy();
  });

  it('says which version it replaced when another admin had made one live in the meantime', async () => {
    const v3Ready = { ...V3, status: 'READY' as const, processingStage: null };
    api.listBuilds.mockResolvedValue(pageOf([V4, v3Ready, V2]));
    api.activateBuild.mockResolvedValue({
      gameId: BUILD_GAME_ID,
      activeBuildId: V4.id,
      previousBuildId: v3Ready.id,
    });
    const user = renderInPanel(table({ canActivate: true }));
    await openMenu(user, 4);
    await user.click(screen.getByRole('menuitem', { name: 'Activate' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Make live' }),
    );

    expect(
      await screen.findByText(
        'Version 4 is now live. It replaced version 3, which another admin had made live in the meantime.',
      ),
    ).toBeTruthy();
  });

  it('shows the refusal in the dialog and leaves the tag where it was', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V4, V2]));
    api.activateBuild.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'INVALID_STATE_TRANSITION',
        message: "This build's files were deleted, so it cannot be activated.",
        requestId: 'req-1',
      }),
    );
    const changed = vi.fn();
    const user = renderInPanel(table({ canActivate: true, onActiveBuildChanged: changed }));
    await openMenu(user, 4);
    await user.click(screen.getByRole('menuitem', { name: 'Activate' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Make live' }));

    expect(
      await within(dialog).findByText(
        "This build's files were deleted, so it cannot be activated.",
      ),
    ).toBeTruthy();
    expect(changed).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(activeTagIn('Version 2')).toBe(true);
    expect(activeTagIn('Version 4')).toBe(false);
  });
});

describe('deleting a version', () => {
  it.each([
    ['the live version', V2, true],
    ['a version on its way', V3, true],
    ['a queued version', { ...V4, status: 'QUEUED' as const }, true],
    ['a version, for an admin who may not delete', V4, false],
  ])('offers no Delete for %s', async (_case, build, canDelete) => {
    api.listBuilds.mockResolvedValue(pageOf([build]));
    const user = renderInPanel(table({ canDelete }));
    await openMenu(user, build.versionNumber);
    expect(screen.getByRole('menuitem', { name: 'Open' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
  });

  it('asks first, deletes the files and reads the history again', async () => {
    const failed = { ...V4, status: 'FAILED' as const };
    api.listBuilds.mockResolvedValue(pageOf([failed, V2]));
    api.deleteBuild.mockResolvedValue(undefined);
    const user = renderInPanel(table({ canDelete: true }));
    await openMenu(user, 4);
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(textOf(within(dialog).getByRole('heading'))).toBe('Delete the files of version 4?');
    expect(textOf(dialog)).toContain('This cannot be undone.');
    await user.click(within(dialog).getByRole('button', { name: 'Delete files' }));

    expect(await screen.findByText('The files of version 4 are deleted.')).toBeTruthy();
    expect(api.deleteBuild).toHaveBeenCalledWith(BUILD_GAME_ID, V4.id);
    await vi.waitFor(() => {
      expect(api.listBuilds).toHaveBeenCalledTimes(2);
    });
  });

  it('keeps the dialog open to try again when the files could not be queued for removal', async () => {
    api.listBuilds.mockResolvedValueOnce(pageOf([V1_KEPT])).mockResolvedValue(pageOf([V1]));
    api.deleteBuild.mockRejectedValue(
      new ApiError({
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        message:
          'The build is deleted, but its files could not be queued for removal. Delete it again in a moment.',
        requestId: 'req-2',
      }),
    );
    const user = renderInPanel(table({ canDelete: true }));
    await openMenu(user, 1);
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete files' }));

    expect(
      await within(dialog).findByText(
        'The build is deleted, but its files could not be queued for removal. Delete it again in a moment.',
      ),
    ).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Delete files' })).toBeTruthy();
    // The row now says so, and keeps Delete to queue the removal again.
    expect(await screen.findByText('Files deleted')).toBeTruthy();
  });

  it('offers to remove the files of a version whose files are marked deleted again', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V1]));
    const user = renderInPanel(table({ canDelete: true }));
    await openMenu(user, 1);
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(textOf(within(dialog).getByRole('heading'))).toBe(
      'Remove the files of version 1 again?',
    );
    expect(within(dialog).getByRole('button', { name: 'Remove files' })).toBeTruthy();
  });
});
