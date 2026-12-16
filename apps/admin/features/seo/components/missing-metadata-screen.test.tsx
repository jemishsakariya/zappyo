import { act, screen, within } from '@testing-library/react';
import type { ListSeoReportQuery, SeoReportItem, SeoReportStatus } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';

import { CHECK_POLL_MS, CHECK_TIME_LIMIT_MS } from '../api/reports.queries';

import { MissingMetadataScreen } from './missing-metadata-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listMissingMetadata: vi.fn<(params: ListSeoReportQuery) => Promise<ListResult<SeoReportItem>>>(),
  listBrokenLinks: vi.fn<(params: ListSeoReportQuery) => Promise<ListResult<SeoReportItem>>>(),
  getReportStatus: vi.fn<() => Promise<SeoReportStatus>>(),
  checkReports: vi.fn<() => Promise<void>>(),
}));
vi.mock('../api/reports.api', () => api);

const CHECKED = '2026-12-16T09:30:00.000Z';
const CHECKED_AGAIN = '2026-12-16T11:00:00.000Z';

function sampleRow(overrides: Partial<SeoReportItem> = {}): SeoReportItem {
  return {
    id: '01900000-0000-7000-8000-000000000001',
    reportType: 'MISSING_METADATA',
    entityType: 'GAME',
    entityId: '01900000-0000-7000-8000-0000000000a1',
    name: 'Car Racing',
    field: 'description',
    problem: 'MISSING',
    linkPath: null,
    checkedAt: CHECKED,
    ...overrides,
  };
}

const ROWS: SeoReportItem[] = [
  sampleRow(),
  sampleRow({
    id: '01900000-0000-7000-8000-000000000002',
    entityType: 'TAG',
    entityId: '01900000-0000-7000-8000-0000000000b1',
    name: 'Racing',
    field: 'title',
    problem: 'TOO_LONG',
  }),
  sampleRow({
    id: '01900000-0000-7000-8000-000000000003',
    entityType: 'CATEGORY',
    entityId: '01900000-0000-7000-8000-0000000000c1',
    name: 'Puzzle',
    field: 'socialImage',
  }),
  sampleRow({
    id: '01900000-0000-7000-8000-000000000004',
    entityType: 'BLOG_POST',
    entityId: '01900000-0000-7000-8000-0000000000d1',
    name: null,
    field: 'description',
    problem: 'TOO_LONG',
  }),
];

function pageOf(rows: SeoReportItem[]): ListResult<SeoReportItem> {
  return { data: rows, meta: { page: 1, pageSize: 24, total: rows.length, totalPages: 1 } };
}

function status(lastCheckedAt: string | null): SeoReportStatus {
  return { lastCheckedAt, missingMetadataCount: 4, brokenLinkCount: 0 };
}

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<MissingMetadataScreen />, { permissions: ['seo.manage'] });
}

function toastsOf(kind: 'success' | 'error'): string[] {
  return currentToasts()
    .filter((item) => item.kind === kind)
    .map((item) => item.message);
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByText(name).closest('tr');
  if (row === null) {
    throw new Error(`No row for ${name}.`);
  }
  return row;
}

beforeEach(() => {
  memoryRouter.reset('/seo/missing-metadata');
  api.listMissingMetadata.mockResolvedValue(pageOf(ROWS));
  api.getReportStatus.mockResolvedValue(status(CHECKED));
  api.checkReports.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  toast.clear();
});

describe('MissingMetadataScreen', () => {
  it('lists each problem with its item, type and words, and when the report was last built', async () => {
    renderScreen();
    expect(screen.getByRole('heading', { level: 1, name: 'Missing metadata' })).toBeDefined();
    expect(await screen.findByText('Car Racing')).toBeDefined();

    expect(within(rowOf('Car Racing')).getByText('Game')).toBeDefined();
    expect(within(rowOf('Car Racing')).getByText('No meta description')).toBeDefined();
    expect(within(rowOf('Racing')).getByText('Meta title longer than 60 characters')).toBeDefined();
    expect(within(rowOf('Puzzle')).getByText('No image when shared')).toBeDefined();
    expect(
      within(rowOf('(deleted)')).getByText('Meta description longer than 155 characters'),
    ).toBeDefined();
    expect(within(rowOf('Car Racing')).getByText('16 Dec 2026')).toBeDefined();
    expect((await screen.findByTestId('report-last-checked')).textContent).toMatch(
      /^Last checked 16 Dec 2026, \d\d:\d\d\. The reports are built once a day\.$/,
    );
    expect(api.listMissingMetadata).toHaveBeenCalledWith(
      { page: 1, pageSize: 24 },
      expect.anything(),
    );
  });

  it('links each item to the editor where it is fixed: a game’s SEO tab, the tag’s dialog, the category', async () => {
    renderScreen();
    expect((await screen.findByRole('link', { name: 'Car Racing' })).getAttribute('href')).toBe(
      '/games/01900000-0000-7000-8000-0000000000a1/seo',
    );
    expect(screen.getByRole('link', { name: 'Racing' }).getAttribute('href')).toBe(
      '/tags?edit=01900000-0000-7000-8000-0000000000b1',
    );
    expect(screen.getByRole('link', { name: 'Puzzle' }).getAttribute('href')).toBe(
      '/categories/01900000-0000-7000-8000-0000000000c1',
    );
    // An item that is gone has nowhere to go.
    expect(screen.queryByRole('link', { name: '(deleted)' })).toBeNull();
  });

  it('filters by type and by problem in the URL', async () => {
    const user = renderScreen();
    await screen.findByText('Car Racing');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'TAG');
    expect(memoryRouter.current()).toBe('/seo/missing-metadata?entityType=TAG');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Problem' }), 'TOO_LONG');
    expect(memoryRouter.current()).toBe('/seo/missing-metadata?entityType=TAG&problem=TOO_LONG');
    expect(api.listMissingMetadata).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, entityType: 'TAG', problem: 'TOO_LONG' },
      expect.anything(),
    );
    // A fixed page has no SEO fields of its own, so it is not a choice.
    expect(
      within(screen.getByRole('combobox', { name: 'Type' })).queryByRole('option', {
        name: 'Fixed page',
      }),
    ).toBeNull();
  });

  it('says so pleasantly when nothing is missing', async () => {
    api.listMissingMetadata.mockResolvedValue(pageOf([]));
    renderScreen();
    expect(await screen.findByText('Nothing is missing')).toBeDefined();
  });

  it('says the report was not built yet before the first check', async () => {
    api.listMissingMetadata.mockResolvedValue(pageOf([]));
    api.getReportStatus.mockResolvedValue(status(null));
    renderScreen();
    expect(await screen.findByText('Not checked yet')).toBeDefined();
    expect(screen.getByTestId('report-last-checked').textContent).toBe(
      'Not checked yet. The reports are built once a day.',
    );
  });

  it('shows the error state with a retry when the report cannot be read', async () => {
    api.listMissingMetadata.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Boom', requestId: 'req-6' }),
    );
    const user = renderScreen();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    await user.click(retry);
    expect(await screen.findByText('Car Racing')).toBeDefined();
  });

  it('shows the loading state while the report is read', () => {
    api.listMissingMetadata.mockReturnValue(new Promise(() => undefined));
    renderScreen();
    expect(screen.getByText('Loading the missing metadata report')).toBeDefined();
  });

  it('checks again: asks for a check, waits for a newer build, then reads the report again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getReportStatus
      .mockResolvedValueOnce(status(CHECKED))
      .mockResolvedValueOnce(status(CHECKED))
      .mockResolvedValue(status(CHECKED_AGAIN));
    const user = renderScreen();
    await screen.findByText('Car Racing');
    await screen.findByText(/^Last checked/);

    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('button', { name: 'Checking…' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(api.checkReports).toHaveBeenCalledOnce();
    expect(api.listMissingMetadata).toHaveBeenCalledOnce();

    await act(() => vi.advanceTimersByTimeAsync(CHECK_POLL_MS));
    expect(screen.getByRole('button', { name: 'Checking…' })).toHaveProperty('disabled', true);
    await act(() => vi.advanceTimersByTimeAsync(CHECK_POLL_MS));
    expect(await screen.findByRole('button', { name: 'Check again' })).toHaveProperty(
      'disabled',
      false,
    );
    expect(api.listMissingMetadata).toHaveBeenCalledTimes(2);
    expect(toastsOf('success')).toEqual(['Check finished. The reports show what it found.']);
  });

  it('stops waiting after the time limit and says the check is taking a while', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = renderScreen();
    await screen.findByText(/^Last checked/);
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    await act(() => vi.advanceTimersByTimeAsync(CHECK_TIME_LIMIT_MS + CHECK_POLL_MS));
    expect(await screen.findByRole('button', { name: 'Check again' })).toHaveProperty(
      'disabled',
      false,
    );
    expect(toastsOf('success')).toEqual([
      'The check is taking a while. Come back later to see what it found.',
    ]);
    expect(api.listMissingMetadata).toHaveBeenCalledOnce();
  });

  it('says when a check cannot be started', async () => {
    api.checkReports.mockRejectedValueOnce(
      new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Not allowed.', requestId: 'req-7' }),
    );
    const user = renderScreen();
    await screen.findByText(/^Last checked/);
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('button', { name: 'Check again' })).toHaveProperty(
      'disabled',
      false,
    );
    expect(toastsOf('error')).toEqual(['Not allowed.']);
  });
});
