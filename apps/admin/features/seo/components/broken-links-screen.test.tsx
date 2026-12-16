import { act, screen, within } from '@testing-library/react';
import type { ListSeoReportQuery, SeoReportItem, SeoReportStatus } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';

import { CHECK_POLL_MS } from '../api/reports.queries';

import { BrokenLinksScreen } from './broken-links-screen';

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
const GAME_ID = '01900000-0000-7000-8000-0000000000a1';
const GROUP_ID = '01900000-0000-7000-8000-0000000000f1';

function sampleRow(overrides: Partial<SeoReportItem> = {}): SeoReportItem {
  return {
    id: '01900000-0000-7000-8000-000000000001',
    reportType: 'BROKEN_LINK',
    entityType: 'GAME',
    entityId: GAME_ID,
    name: 'Car Racing',
    field: 'howToPlayHtml',
    problem: 'UNPUBLISHED',
    linkPath: '/game/hidden-racer',
    checkedAt: CHECKED,
    ...overrides,
  };
}

const LINK_TO_HIDDEN_GAME = sampleRow();
const ROWS: SeoReportItem[] = [
  LINK_TO_HIDDEN_GAME,
  sampleRow({
    id: '01900000-0000-7000-8000-000000000002',
    field: 'longDescriptionHtml',
    problem: 'NOT_FOUND',
    linkPath: '/category/gone',
  }),
  sampleRow({
    id: '01900000-0000-7000-8000-000000000003',
    entityType: 'STATIC_ROUTE',
    entityId: GROUP_ID,
    name: 'Site questions',
    field: 'faq:01900000-0000-7000-8000-0000000000f2',
    problem: 'NOT_FOUND',
    linkPath: '/help/old',
  }),
  sampleRow({
    id: '01900000-0000-7000-8000-000000000004',
    entityType: 'CONTENT_PAGE',
    entityId: '01900000-0000-7000-8000-0000000000e1',
    name: 'About us',
    field: 'contentHtml',
    linkPath: '/blog/draft-post',
  }),
];

function pageOf(rows: SeoReportItem[]): ListResult<SeoReportItem> {
  return { data: rows, meta: { page: 1, pageSize: 24, total: rows.length, totalPages: 1 } };
}

function status(lastCheckedAt: string | null): SeoReportStatus {
  return { lastCheckedAt, missingMetadataCount: 0, brokenLinkCount: 4 };
}

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<BrokenLinksScreen />, { permissions: ['seo.manage'] });
}

function rowOf(linkPath: string): HTMLElement {
  const row = screen.getByText(linkPath).closest('tr');
  if (row === null) {
    throw new Error(`No row for ${linkPath}.`);
  }
  return row;
}

beforeEach(() => {
  memoryRouter.reset('/seo/broken-links');
  api.listBrokenLinks.mockResolvedValue(pageOf(ROWS));
  api.getReportStatus.mockResolvedValue(status(CHECKED));
  api.checkReports.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  toast.clear();
});

describe('BrokenLinksScreen', () => {
  it('lists each broken link with the item and text that hold it, the reason and the day found', async () => {
    renderScreen();
    expect(screen.getByRole('heading', { level: 1, name: 'Broken links' })).toBeDefined();
    expect(await screen.findByText('/game/hidden-racer')).toBeDefined();

    const hidden = rowOf('/game/hidden-racer');
    expect(within(hidden).getByText('Game · How to play')).toBeDefined();
    expect(within(hidden).getByText('Page not public')).toBeDefined();
    expect(within(hidden).getByText('16 Dec 2026')).toBeDefined();
    expect(within(rowOf('/category/gone')).getByText('Page not found')).toBeDefined();
    expect(within(rowOf('/help/old')).getByText('FAQ group · An FAQ answer')).toBeDefined();
    expect(within(rowOf('/blog/draft-post')).getByText('Page · Content')).toBeDefined();
  });

  it('links each source to where the text with the link is edited', async () => {
    renderScreen();
    await screen.findByText('/game/hidden-racer');
    const linkIn = (linkPath: string): string | null =>
      within(rowOf(linkPath)).getByRole('link').getAttribute('href');
    expect(linkIn('/game/hidden-racer')).toBe(`/games/${GAME_ID}/content`);
    expect(linkIn('/category/gone')).toBe(`/games/${GAME_ID}/basic`);
    expect(linkIn('/help/old')).toBe('/faqs');
    expect(linkIn('/blog/draft-post')).toBe('/pages/01900000-0000-7000-8000-0000000000e1');
  });

  it('filters by where the link is and by reason in the URL', async () => {
    const user = renderScreen();
    await screen.findByText('/game/hidden-racer');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Found in' }), 'STATIC_ROUTE');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Reason' }), 'UNPUBLISHED');
    expect(memoryRouter.current()).toBe(
      '/seo/broken-links?entityType=STATIC_ROUTE&problem=UNPUBLISHED',
    );
    expect(api.listBrokenLinks).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, entityType: 'STATIC_ROUTE', problem: 'UNPUBLISHED' },
      expect.anything(),
    );
  });

  it('shows the loading state, then the empty state', async () => {
    let answer: (page: ListResult<SeoReportItem>) => void = () => undefined;
    api.listBrokenLinks.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderScreen();
    expect(screen.getByText('Loading the broken links report')).toBeDefined();
    act(() => {
      answer(pageOf([]));
    });
    expect(await screen.findByText('No broken links')).toBeDefined();
  });

  it('says the report was not built yet before the first check', async () => {
    api.listBrokenLinks.mockResolvedValue(pageOf([]));
    api.getReportStatus.mockResolvedValue(status(null));
    renderScreen();
    expect(await screen.findByText('Not checked yet')).toBeDefined();
  });

  it('shows the error state with a retry', async () => {
    api.listBrokenLinks.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Boom', requestId: 'req-8' }),
    );
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('/game/hidden-racer')).toBeDefined();
  });

  it('checks again with progress, and the fixed link leaves the report', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getReportStatus
      .mockResolvedValueOnce(status(CHECKED))
      .mockResolvedValue(status(CHECKED_AGAIN));
    const user = renderScreen();
    await screen.findByText('/game/hidden-racer');
    await screen.findByText(/^Last checked/);
    api.listBrokenLinks.mockResolvedValue(
      pageOf(ROWS.filter((row) => row.id !== LINK_TO_HIDDEN_GAME.id)),
    );

    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('button', { name: 'Checking…' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.getByText('Checking every public page. This can take a minute.')).toBeDefined();

    await act(() => vi.advanceTimersByTimeAsync(CHECK_POLL_MS));
    expect(await screen.findByRole('button', { name: 'Check again' })).toHaveProperty(
      'disabled',
      false,
    );
    expect(screen.queryByText('/game/hidden-racer')).toBeNull();
    expect(screen.getByText('/category/gone')).toBeDefined();
    expect(currentToasts().map((item) => item.message)).toEqual([
      'Check finished. The reports show what it found.',
    ]);
  });
});
