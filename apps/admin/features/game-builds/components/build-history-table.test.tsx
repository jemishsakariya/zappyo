import { act, screen, within } from '@testing-library/react';
import type { AdminBuildSummary, PaginationQuery } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ListResult } from '@/services/api-client';
import { pageOf, renderInPanel } from '@/test/admin-users-samples';
import { BUILD_GAME_ID, sampleAdminBuild } from '@/test/build-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { memoryRouter } from '@/test/memory-router';

import { BuildHistoryTable } from './build-history-table';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listBuilds:
    vi.fn<(gameId: string, params: PaginationQuery) => Promise<ListResult<AdminBuildSummary>>>(),
  getBuild: vi.fn(),
  updateBuild: vi.fn(),
  retryBuild: vi.fn(),
  cancelBuild: vi.fn(),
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
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the version history', () => {
  it('lists every version with its status, size, uploader and date, the live one tagged', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V2, V1]));
    renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={false} />);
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
    renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={false} />);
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
    renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={false} />);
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
    const user = renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={false} />);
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
    renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={false} />);
    const link = await screen.findByRole('link', { name: 'Version 1' });
    expect(link.closest('td')?.querySelectorAll('span.text-meta')).toHaveLength(0);
  });

  it('opens a version from its row menu', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V2]));
    const user = renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={false} />);
    await screen.findByRole('link', { name: 'Version 2' });
    await user.click(screen.getByRole('button', { name: 'Actions for Version 2' }));
    expect(attributeOf(screen.getByRole('menuitem', { name: 'Open' }), 'href')).toBe(
      `/games/${BUILD_GAME_ID}/builds/${V2.id}`,
    );
  });

  it('offers Preview, as a full page load, for a ready version with its files', async () => {
    api.listBuilds.mockResolvedValue(pageOf([V2]));
    const user = renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview />);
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
    const user = renderInPanel(
      <BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={canPreview} />,
    );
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
    renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={false} />);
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
    renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={false} />);
    await screen.findByRole('link', { name: 'Version 2' });
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(api.listBuilds).toHaveBeenCalledOnce();
  });

  it('says when there is no version yet', async () => {
    api.listBuilds.mockResolvedValue(pageOf([]));
    renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={false} />);
    expect(await screen.findByText('No versions yet')).toBeTruthy();
    expect(
      screen.getByText('Each uploaded build becomes a version here, newest first.'),
    ).toBeTruthy();
  });

  it('says when the history cannot be loaded', async () => {
    api.listBuilds.mockRejectedValue(new Error('offline'));
    renderInPanel(<BuildHistoryTable gameId={BUILD_GAME_ID} canPreview={false} />);
    expect(await screen.findByText('We could not load the version history')).toBeTruthy();
  });
});
