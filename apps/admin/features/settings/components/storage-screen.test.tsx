import { screen, within } from '@testing-library/react';
import type { StorageUsage } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { JOB_GAME_ID, sampleStorageUsage } from '@/test/jobs-samples';
import { memoryRouter } from '@/test/memory-router';

import { StorageScreen } from './storage-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({ getStorageUsage: vi.fn<() => Promise<StorageUsage>>() }));
vi.mock('../api/storage-usage.api', () => api);

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<StorageScreen />, { permissions: ['settings.manage'] });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));
  memoryRouter.reset('/system/storage');
  api.getStorageUsage.mockReset().mockResolvedValue(sampleStorageUsage());
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the storage screen', () => {
  it('shows a loading state, then the total and each bucket', async () => {
    renderScreen();
    expect(screen.getByText('Loading the storage use')).toBeDefined();
    const totals = await screen.findByRole('region', { name: 'Space used' });
    expect(textOf(totals)).toContain('Total used3 GB');
    expect(textOf(totals)).toContain('Quarantine5 MB');
    expect(textOf(totals)).toContain('Games2 GB');
    expect(textOf(totals)).toContain('1,200 files');
  });

  it('lists the biggest games, linked to their builds', async () => {
    renderScreen();
    const games = await screen.findByRole('region', { name: 'Biggest games' });
    const table = within(games).getByRole('table');
    const car = within(table).getByRole('link', { name: 'Car Racing' });
    expect(attributeOf(car, 'href')).toBe(`/games/${JOB_GAME_ID}/builds`);
    expect(textOf(car.closest('tr'))).toContain('1.5 GB');
    expect(textOf(car.closest('tr'))).toContain('4');
  });

  it('lists only the inactive builds the rule will clean, with the space they free, and no clean button', async () => {
    renderScreen();
    const inactive = await screen.findByRole('region', { name: 'Inactive builds to clean' });
    expect(textOf(inactive)).toContain('1 build will be cleaned, freeing 300 MB.');
    const rows = within(within(inactive).getByRole('table')).getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(textOf(rows[1] ?? null)).toContain('Car Racing, version 1');
    expect(textOf(inactive)).toContain('A game’s live build is never cleaned.');
    expect(
      attributeOf(within(inactive).getByRole('link', { name: 'Games settings' }), 'href'),
    ).toBe('/system/settings/games');
    expect(screen.queryByRole('button', { name: /clean/i })).toBeNull();
    expect(textOf(screen.getByRole('region', { name: 'Temporary files' }))).toContain(
      '2 KB in 3 files.',
    );
  });

  it('says when no inactive build is due', async () => {
    const usage = sampleStorageUsage();
    if (usage.status === 'MEASURED') {
      usage.inactiveBuilds = { builds: [], count: 0, bytes: 0 };
    }
    api.getStorageUsage.mockResolvedValue(usage);
    renderScreen();
    expect(await screen.findByText('No inactive build is due for cleaning.')).toBeDefined();
  });

  it('shows the empty state until the storage is first measured', async () => {
    api.getStorageUsage.mockResolvedValue({ status: 'NEVER_MEASURED' });
    renderScreen();
    expect(await screen.findByText('Not measured yet')).toBeDefined();
    expect(screen.queryByText('Total used')).toBeNull();
  });

  it('shows the error state with the request id', async () => {
    api.getStorageUsage.mockRejectedValue(
      new ApiError({
        status: 500,
        code: 'INTERNAL_ERROR',
        message: 'Down.',
        requestId: 'req-st-1',
      }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load the storage use')).toBeDefined();
    expect(screen.getAllByText(/req-st-1/).length).toBeGreaterThan(0);
  });
});
