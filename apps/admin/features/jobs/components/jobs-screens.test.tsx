import { screen, waitFor, within } from '@testing-library/react';
import type {
  FailedBuild,
  ListFailedBuildsQuery,
  ListSystemJobsQuery,
  SystemJob,
  SystemQueues,
} from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { pageOf, renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import {
  JOB_BUILD_ID,
  JOB_GAME_ID,
  sampleEmailJob,
  sampleFailedBuild,
  sampleJob,
  sampleQueues,
} from '@/test/jobs-samples';
import { memoryRouter } from '@/test/memory-router';

import { FailedUploadsScreen } from './failed-uploads-screen';
import { JobsScreen } from './jobs-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getQueues: vi.fn<() => Promise<SystemQueues>>(),
  listJobs: vi.fn<(params: ListSystemJobsQuery) => Promise<ListResult<SystemJob>>>(),
  listFailedBuilds: vi.fn<(params: ListFailedBuildsQuery) => Promise<ListResult<FailedBuild>>>(),
}));
vi.mock('../api/jobs.api', () => api);

const builds = vi.hoisted(() => ({
  retryBuild: vi.fn<(gameId: string, buildId: string) => Promise<unknown>>(),
}));
vi.mock('@/features/game-builds/api/builds.api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  retryBuild: builds.retryBuild,
}));

const SERVER_DOWN = new ApiError({
  status: 500,
  code: 'INTERNAL_ERROR',
  message: 'Down.',
  requestId: 'req-jobs-1',
});

/** A job as a careless API could send it: with its payload. The screen must not show it. */
function jobWithPayload(): SystemJob {
  const careless = {
    ...sampleEmailJob(),
    data: {
      to: 'player@example.test',
      link: 'https://site.example.test/reset?token=tok-secret-77',
    },
  };
  return careless;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));
  memoryRouter.reset('/system/jobs');
  api.getQueues.mockReset().mockResolvedValue(sampleQueues());
  api.listJobs.mockReset().mockResolvedValue(pageOf([sampleJob(), jobWithPayload()]));
  api.listFailedBuilds.mockReset().mockResolvedValue(pageOf([sampleFailedBuild()]));
  builds.retryBuild.mockReset().mockResolvedValue({});
});

afterEach(() => {
  vi.useRealTimers();
  toast.clear();
});

describe('the jobs screen', () => {
  it('shows loading states, then a card per queue with its counts', async () => {
    renderInPanel(<JobsScreen />, { permissions: ['games.view'] });
    expect(screen.getByText('Loading the queues')).toBeDefined();
    const card = await screen.findByRole('region', { name: 'Game processing' });
    expect(textOf(card)).toContain('Running1');
    expect(textOf(card)).toContain('Failed2');
    expect(textOf(card)).toContain('Completed12');
    expect(textOf(screen.getByRole('region', { name: 'Analytics' }))).toContain('Paused');
    // The shared status badge, as everywhere else (P8-AD-08).
    const paused = within(screen.getByRole('region', { name: 'Analytics' })).getByText('Paused');
    expect(paused.getAttribute('data-tone')).toBe('warning');
    expect(textOf(screen.getByRole('region', { name: 'Email' }))).toContain('Waiting4');
    expect(screen.getAllByRole('region').length).toBeGreaterThanOrEqual(5);
  });

  it('lists the jobs, newest first, and narrows them by queue and state in the URL', async () => {
    const user = renderInPanel(<JobsScreen />, { permissions: ['games.view'] });
    const job = await screen.findByRole('button', { name: 'Process build' });
    const row = job.closest('tr');
    expect(textOf(row)).toContain('Failed');
    expect(textOf(row)).toContain('Game processing');
    expect(textOf(row)).toContain('3 of 3 tries');
    expect(api.listJobs).toHaveBeenLastCalledWith({ page: 1, pageSize: 24 }, expect.anything());

    await user.selectOptions(screen.getByRole('combobox', { name: 'State' }), 'FAILED');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Queue' }), 'game-processing');
    await waitFor(() => {
      expect(api.listJobs).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 24, state: 'FAILED', queue: 'game-processing' },
        expect.anything(),
      );
    });
    const url = new URL(memoryRouter.current(), 'http://panel.test');
    expect(url.searchParams.get('state')).toBe('FAILED');
    expect(url.searchParams.get('queue')).toBe('game-processing');
  });

  it('opens a job with its error and links to its game and build', async () => {
    const user = renderInPanel(<JobsScreen />, { permissions: ['games.view'] });
    await user.click(await screen.findByRole('button', { name: 'Process build' }));
    const drawer = await screen.findByRole('dialog', { name: 'Process build' });
    expect(textOf(drawer)).toContain('The scanner did not answer in time.');
    expect(textOf(drawer)).toContain(`process-build.${JOB_BUILD_ID}`);
    expect(attributeOf(within(drawer).getByRole('link', { name: 'Open the game' }), 'href')).toBe(
      `/games/${JOB_GAME_ID}`,
    );
    expect(attributeOf(within(drawer).getByRole('link', { name: 'Open the build' }), 'href')).toBe(
      `/games/${JOB_GAME_ID}/builds/${JOB_BUILD_ID}`,
    );
  });

  it('shows the build id of a job that does not name its game', async () => {
    api.listJobs.mockResolvedValue(pageOf([sampleJob({ gameId: null, state: 'COMPLETED' })]));
    memoryRouter.reset(`/system/jobs?open=process-build.${JOB_BUILD_ID}`);
    renderInPanel(<JobsScreen />, { permissions: ['games.view'] });
    const drawer = await screen.findByRole('dialog', { name: 'Process build' });
    const worksOn = within(drawer).getByRole('region', { name: 'Works on' });
    expect(textOf(worksOn)).toContain(JOB_BUILD_ID);
    expect(within(drawer).queryByRole('link')).toBeNull();
  });

  it('never shows a job’s payload, even when one is sent', async () => {
    memoryRouter.reset('/system/jobs?open=42');
    renderInPanel(<JobsScreen />, { permissions: ['games.view'] });
    const drawer = await screen.findByRole('dialog', { name: 'Send email' });
    expect(textOf(drawer)).toContain('No error was recorded.');
    expect(textOf(drawer)).toContain('A job’s data is never shown here');
    for (const text of [textOf(drawer), textOf(document.body)]) {
      expect(text).not.toContain('player@example.test');
      expect(text).not.toContain('tok-secret-77');
    }
  });

  it('says when an opened job is no longer on the page', async () => {
    memoryRouter.reset('/system/jobs?open=gone');
    renderInPanel(<JobsScreen />, { permissions: ['games.view'] });
    const drawer = await screen.findByRole('dialog', { name: 'Job' });
    expect(await within(drawer).findByText(/This job is not on the page shown/)).toBeDefined();
  });

  it('shows the error states with the request id, and the empty state', async () => {
    api.getQueues.mockRejectedValue(SERVER_DOWN);
    api.listJobs.mockResolvedValue(pageOf([]));
    renderInPanel(<JobsScreen />, { permissions: ['games.view'] });
    expect(await screen.findByText('We could not load the queues')).toBeDefined();
    expect(screen.getAllByText(/req-jobs-1/).length).toBeGreaterThan(0);
    expect(await screen.findByText('No jobs')).toBeDefined();
  });

  it('shows the error state of the jobs list', async () => {
    api.listJobs.mockRejectedValue(SERVER_DOWN);
    renderInPanel(<JobsScreen />, { permissions: ['games.view'] });
    expect(await screen.findByText('We could not load the jobs')).toBeDefined();
  });
});

describe('the failed uploads screen', () => {
  beforeEach(() => {
    memoryRouter.reset('/system/jobs/failed-uploads');
  });

  it('lists each failed build with its game, build and reason', async () => {
    renderInPanel(<FailedUploadsScreen />, { permissions: ['games.view'] });
    expect(screen.getByText('Loading the failed uploads')).toBeDefined();
    const game = await screen.findByRole('link', { name: 'Car Racing' });
    expect(attributeOf(game, 'href')).toBe(`/games/${JOB_GAME_ID}/builds`);
    expect(attributeOf(screen.getByRole('link', { name: 'Version 3' }), 'href')).toBe(
      `/games/${JOB_GAME_ID}/builds/${JOB_BUILD_ID}`,
    );
    const row = game.closest('tr');
    expect(textOf(row)).toContain('The security scan could not be completed.');
    expect(textOf(row)).toContain('SCAN_UNAVAILABLE');
    expect(attributeOf(screen.getByRole('link', { name: 'Failed uploads' }), 'aria-current')).toBe(
      'page',
    );
  });

  it('retries a failed build through its own route, after asking', async () => {
    const user = renderInPanel(<FailedUploadsScreen />, {
      permissions: ['games.view', 'builds.upload'],
    });
    await screen.findByRole('link', { name: 'Car Racing' });
    await user.click(screen.getByRole('button', { name: 'Actions for Car Racing, version 3' }));
    await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Retry' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Retry Car Racing, version 3?' });
    await user.click(within(dialog).getByRole('button', { name: 'Retry build' }));
    await waitFor(() => {
      expect(builds.retryBuild).toHaveBeenCalledWith(JOB_GAME_ID, JOB_BUILD_ID);
    });
    expect(await screen.findByText('Car Racing, version 3 queued again')).toBeDefined();
    await waitFor(() => {
      expect(api.listFailedBuilds).toHaveBeenCalledTimes(2);
    });
  });

  it('hides Retry without builds.upload, and for a rejected build', async () => {
    api.listFailedBuilds.mockResolvedValue(
      pageOf([
        sampleFailedBuild(),
        sampleFailedBuild({
          id: '0190b5a4-0000-7000-8000-00000000d009',
          versionNumber: 4,
          status: 'REJECTED',
          errorCode: 'MALWARE_DETECTED',
        }),
      ]),
    );
    const user = renderInPanel(<FailedUploadsScreen />, { permissions: ['games.view'] });
    await screen.findByRole('link', { name: 'Version 3' });
    await user.click(screen.getByRole('button', { name: 'Actions for Car Racing, version 3' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Open the build' })).toBeDefined();
    expect(within(menu).queryByRole('menuitem', { name: 'Retry' })).toBeNull();
    await user.keyboard('{Escape}');

    const rejected = screen.getByRole('link', { name: 'Version 4' }).closest('tr');
    expect(textOf(rejected)).toContain('Rejected');
  });

  it('offers no Retry for a rejected build, even with builds.upload', async () => {
    api.listFailedBuilds.mockResolvedValue(
      pageOf([sampleFailedBuild({ status: 'REJECTED', errorCode: 'MALWARE_DETECTED' })]),
    );
    const user = renderInPanel(<FailedUploadsScreen />, {
      permissions: ['games.view', 'builds.upload'],
    });
    await screen.findByRole('link', { name: 'Version 3' });
    await user.click(screen.getByRole('button', { name: 'Actions for Car Racing, version 3' }));
    expect(within(screen.getByRole('menu')).queryByRole('menuitem', { name: 'Retry' })).toBeNull();
  });

  it('shows the empty and error states', async () => {
    api.listFailedBuilds.mockResolvedValueOnce(pageOf([]));
    renderInPanel(<FailedUploadsScreen />, { permissions: ['games.view'] });
    expect(await screen.findByText('No failed uploads')).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    api.listFailedBuilds.mockRejectedValue(SERVER_DOWN);
    renderInPanel(<FailedUploadsScreen />, { permissions: ['games.view'] });
    expect(await screen.findByText('We could not load the failed uploads')).toBeDefined();
    expect(screen.getAllByText(/req-jobs-1/).length).toBeGreaterThan(0);
  });
});
