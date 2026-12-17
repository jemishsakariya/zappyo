import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import {
  BUILD_ERROR_CODES,
  type AdminBuild,
  type BuildErrorCode,
  type UpdateBuildBody,
} from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { BUILD_GAME_ID, sampleAdminBuild } from '@/test/build-samples';

import { buildKeys } from '../api/builds.queries';
import { FAILURE_ADVICE } from '../lib/build-status';

import { BuildStatusPanel } from './build-status-panel';

const api = vi.hoisted(() => ({
  getBuild: vi.fn<(gameId: string, buildId: string) => Promise<AdminBuild>>(),
  listBuilds: vi.fn(),
  updateBuild:
    vi.fn<(gameId: string, buildId: string, body: UpdateBuildBody) => Promise<AdminBuild>>(),
  retryBuild: vi.fn<(gameId: string, buildId: string) => Promise<AdminBuild>>(),
  cancelBuild: vi.fn<(gameId: string, buildId: string) => Promise<AdminBuild>>(),
}));
vi.mock('../api/builds.api', () => api);

const BUILD_ID = sampleAdminBuild().id;
const DETAILS = `/games/${BUILD_GAME_ID}/builds/${BUILD_ID}`;
const DELETED_AT = '2026-12-11T09:00:00.000Z';

type Options = {
  canChange?: boolean;
  canPreview?: boolean;
  onFinished?: (build: AdminBuild) => void;
  detailsHref?: string | null;
  client?: QueryClient;
};

function renderPanel({
  canChange = true,
  canPreview,
  onFinished,
  detailsHref = DETAILS,
  client = new QueryClient(),
}: Options = {}): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <BuildStatusPanel
      gameId={BUILD_GAME_ID}
      buildId={BUILD_ID}
      canChange={canChange}
      detailsHref={detailsHref}
      {...(canPreview === undefined ? {} : { canPreview })}
      {...(onFinished === undefined ? {} : { onFinished })}
    />,
    { client },
  );
}

/** A build the worker has given up on, with the message it wrote. */
function failed(code: BuildErrorCode, overrides: Partial<AdminBuild> = {}): AdminBuild {
  return sampleAdminBuild({
    status: 'FAILED',
    processingStage: 'EXTRACT',
    errorCode: code,
    errorMessage: `Worker says: ${code}`,
    ...overrides,
  });
}

/** The panel's own live line (the toaster has one too). */
function panelStatus(): HTMLElement {
  return within(screen.getByRole('region', { name: /^Version / })).getByRole('status');
}

function steps(): HTMLElement {
  return screen.getByRole('list', { name: 'Build steps' });
}

beforeEach(() => {
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
});

afterEach(() => {
  vi.useRealTimers();
  toast.clear();
});

describe('the build status panel', () => {
  it('shows a loading shape until the build arrives (P8-AD-08)', async () => {
    api.getBuild.mockReturnValue(new Promise(() => undefined));
    renderPanel();
    const region = (await screen.findByText('Loading the build')).closest('[aria-busy]');
    expect(region?.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText(/…$/)).toBeNull();
  });

  it('shows a queued build waiting, with the steps it has passed', async () => {
    api.getBuild.mockResolvedValue(sampleAdminBuild({ status: 'QUEUED', progressPercent: 0 }));
    renderPanel();
    const panel = await screen.findByRole('region', { name: 'Version 1' });
    expect(within(panel).getByRole('heading', { level: 3, name: 'Version 1' })).toBeTruthy();
    expect(within(panel).getByText('Queued', { selector: '[data-tone]' })).toBeTruthy();
    const items = within(steps()).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Uploaded (done)',
      'Queued',
      'Security scan',
      'Processing files',
      'Ready',
    ]);
    expect(attributeOf(items[1], 'aria-current')).toBe('step');
    expect(textOf(panelStatus())).toMatch(/^Waiting to be processed\.$/);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByText(/You can leave this page/)).toBeTruthy();
  });

  it('shows the stage and progress of a build being processed', async () => {
    api.getBuild.mockResolvedValue(
      sampleAdminBuild({ status: 'PROCESSING', processingStage: 'EXTRACT', progressPercent: 40 }),
    );
    renderPanel();
    const bar = await screen.findByRole('progressbar', { name: 'Processing version 1' });
    expect(attributeOf(bar, 'aria-valuenow')).toBe('40');
    expect(textOf(panelStatus())).toContain('Extracting the files.');
    const items = within(steps()).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Uploaded (done)',
      'Queued (done)',
      'Security scan (done)',
      'Processing files',
      'Ready',
    ]);
    expect(attributeOf(items[3], 'aria-current')).toBe('step');
  });

  it('shows the security scan, and that a stop was asked for', async () => {
    api.getBuild.mockResolvedValue(
      sampleAdminBuild({
        status: 'SCANNING',
        processingStage: 'MALWARE_SCAN',
        progressPercent: 10,
        isCancelRequested: true,
      }),
    );
    renderPanel();
    expect(attributeOf(await screen.findByRole('progressbar'), 'aria-valuenow')).toBe('10');
    expect(textOf(panelStatus())).toContain(
      'Checking the files for problems: scanning for malware. Stopping, as asked.',
    );
  });

  it('shows what a ready build is, with a link to its details', async () => {
    api.getBuild.mockResolvedValue(sampleAdminBuild());
    renderPanel();
    expect(await screen.findByText('This version is ready.')).toBeTruthy();
    const facts = screen.getByText('Engine').closest('dl');
    expect(textOf(facts)).toContain('EnginePhaserStart fileindex.htmlFiles12Size2.5 MB');
    expect(
      attributeOf(screen.getByRole('link', { name: 'View the build’s details' }), 'href'),
    ).toBe(DETAILS);
    expect(textOf(within(steps()).getAllByRole('listitem').at(-1))).toContain('Ready (done)');
    expect(within(steps()).queryByRole('listitem', { current: 'step' })).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers Preview on a ready build to an admin who may preview, as a full page load', async () => {
    api.getBuild.mockResolvedValue(sampleAdminBuild());
    renderPanel({ canPreview: true });
    const preview = await screen.findByRole('link', { name: 'Preview' });
    expect(attributeOf(preview, 'href')).toBe(`${DETAILS}/preview`);
    expect(preview.tagName).toBe('A');
  });

  it.each([
    ['may not preview', sampleAdminBuild(), false],
    [
      'has a build whose files were deleted',
      sampleAdminBuild({ filesDeletedAt: DELETED_AT }),
      true,
    ],
    ['has a build with no start file', sampleAdminBuild({ entryPoint: null }), true],
  ])('offers no Preview when the admin %s', async (_case, build, canPreview) => {
    api.getBuild.mockResolvedValue(build);
    renderPanel({ canPreview });
    await screen.findByText('This version is ready.');
    expect(screen.queryByRole('link', { name: 'Preview' })).toBeNull();
  });

  it('offers no Preview by default, or on a failed build', async () => {
    api.getBuild.mockResolvedValueOnce(sampleAdminBuild());
    renderPanel();
    await screen.findByText('This version is ready.');
    expect(screen.queryByRole('link', { name: 'Preview' })).toBeNull();
    cleanup();
    api.getBuild.mockResolvedValueOnce(failed('PROCESSING_ERROR'));
    renderPanel({ canPreview: true });
    await screen.findByRole('button', { name: 'Retry' });
    expect(screen.queryByRole('link', { name: 'Preview' })).toBeNull();
  });

  it('names an engine chosen by hand, or an unknown one, and missing facts', async () => {
    api.getBuild.mockResolvedValueOnce(sampleAdminBuild({ gameTypeOverride: 'GODOT' }));
    renderPanel({ detailsHref: null });
    expect(await screen.findByText('Godot (chosen by hand)')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says an undetected engine plays as HTML5', async () => {
    api.getBuild.mockResolvedValueOnce(
      sampleAdminBuild({
        detectedGameType: null,
        entryPoint: null,
        fileCount: null,
        totalSizeBytes: null,
      }),
    );
    renderPanel();
    await screen.findByText('This version is ready.');
    expect(textOf(screen.getByText('Engine').closest('dl'))).toContain(
      'EngineUnknown — treated as HTML5Start fileNoneFiles—Size—',
    );
  });

  it('reads the build again until it ends, then tells the screen once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const ready = sampleAdminBuild();
    api.getBuild
      .mockResolvedValueOnce(sampleAdminBuild({ status: 'PROCESSING', processingStage: 'STORE' }))
      .mockResolvedValue(ready);
    const onFinished = vi.fn<(build: AdminBuild) => void>();
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    renderPanel({ onFinished, client });
    await screen.findByText('Storing the files.');
    expect(onFinished).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(2_100));
    await screen.findByText('This version is ready.');
    expect(api.getBuild).toHaveBeenCalledTimes(2);
    expect(api.getBuild).toHaveBeenCalledWith(BUILD_GAME_ID, BUILD_ID, expect.any(AbortSignal));
    expect(onFinished).toHaveBeenCalledExactlyOnceWith(ready);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: buildKeys.list(BUILD_GAME_ID) });

    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(api.getBuild).toHaveBeenCalledTimes(2);
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it('announces the end in the same live region that said what the build was doing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getBuild
      .mockResolvedValueOnce(
        sampleAdminBuild({ status: 'SCANNING', processingStage: 'MALWARE_SCAN' }),
      )
      .mockResolvedValue(failed('INVALID_ARCHIVE'));
    renderPanel();
    await screen.findByRole('progressbar');
    const live = panelStatus();
    expect(textOf(live)).toMatch(/^Checking the files for problems/);

    await act(() => vi.advanceTimersByTimeAsync(2_100));
    await screen.findByText('Worker says: INVALID_ARCHIVE', { exact: false });
    // The same element, still in the page: a screen reader reads the change.
    expect(panelStatus()).toBe(live);
    expect(live.isConnected).toBe(true);
    expect(textOf(live)).toBe('This build could not be processed.');
  });

  it('does not read a build again, or tell the screen, when it had already ended', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getBuild.mockResolvedValue(failed('INVALID_ARCHIVE'));
    const onFinished = vi.fn<(build: AdminBuild) => void>();
    renderPanel({ onFinished });
    await screen.findByText('This build could not be processed.');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(api.getBuild).toHaveBeenCalledOnce();
    expect(onFinished).not.toHaveBeenCalled();
  });

  it('does not tell the screen again when an ended build is read again', async () => {
    api.getBuild
      .mockResolvedValueOnce(failed('PROCESSING_ERROR'))
      .mockResolvedValue(failed('PROCESSING_ERROR', { updatedAt: '2026-12-10T10:06:00.000Z' }));
    const onFinished = vi.fn<(build: AdminBuild) => void>();
    const client = new QueryClient();
    renderPanel({ onFinished, client });
    await screen.findByText('This build could not be processed.');
    await act(() => client.invalidateQueries({ queryKey: buildKeys.all }));
    await waitFor(() => {
      expect(api.getBuild).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByText('This build could not be processed.')).toBeTruthy();
    expect(onFinished).not.toHaveBeenCalled();
  });

  it.each(BUILD_ERROR_CODES)('says what to do about %s', async (code) => {
    api.getBuild.mockResolvedValue(failed(code));
    renderPanel();
    expect(await screen.findByText(FAILURE_ADVICE[code])).toBeTruthy();
    expect(textOf(screen.getByText(`Worker says: ${code}`).closest('p'))).toContain(
      `Reason: Worker says: ${code}`,
    );
  });

  it('offers Retry for a failure that may pass, and shows the build queued again', async () => {
    api.getBuild.mockResolvedValue(failed('SCAN_UNAVAILABLE', { processingStage: 'MALWARE_SCAN' }));
    api.retryBuild.mockResolvedValue(sampleAdminBuild({ status: 'QUEUED', processingStage: null }));
    const user = renderPanel();
    await screen.findByText('This build could not be processed.');
    expect(textOf(within(steps()).getAllByRole('listitem')[2])).toContain(
      'Security scan (stopped here)',
    );
    expect(attributeOf(screen.getByRole('link', { name: 'Show log' }), 'href')).toBe(
      `${DETAILS}#build-log`,
    );
    expect(screen.queryByRole('link', { name: 'Upload a different build' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(api.retryBuild).toHaveBeenCalledExactlyOnceWith(BUILD_GAME_ID, BUILD_ID);
    expect(await screen.findByText('Waiting to be processed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('says Retrying while the retry is on its way, and a failed retry in a toast', async () => {
    let fail: (error: Error) => void = () => undefined;
    api.getBuild.mockResolvedValue(failed('PROCESSING_ERROR'));
    api.retryBuild.mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(screen.getByRole('button', { name: 'Retrying…' })).toHaveProperty('disabled', true);
    act(() => {
      fail(new Error('offline'));
    });
    expect(await screen.findByText('The build could not be retried.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toHaveProperty('disabled', false);
  });

  it('asks for a new upload when trying again cannot help', async () => {
    api.getBuild.mockResolvedValue(failed('INVALID_ARCHIVE'));
    renderPanel();
    expect(
      attributeOf(await screen.findByRole('link', { name: 'Upload a different build' }), 'href'),
    ).toBe(`/games/${BUILD_GAME_ID}/builds#build-upload`);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('never offers Retry for a rejected build', async () => {
    api.getBuild.mockResolvedValue(
      sampleAdminBuild({
        status: 'REJECTED',
        processingStage: 'MALWARE_SCAN',
        errorCode: 'MALWARE_DETECTED',
        errorMessage: 'game.js: Eicar-Signature',
      }),
    );
    renderPanel();
    expect(
      await screen.findByText('This build failed a security check and cannot be used.'),
    ).toBeTruthy();
    expect(screen.getByText('The security scan flagged a file.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('link', { name: 'Upload a different build' })).toBeTruthy();
    expect(textOf(within(steps()).getAllByRole('listitem')[2])).toContain(
      'Security scan (stopped here)',
    );
  });

  it('lets the admin choose the start file, then retries with it', async () => {
    const build = failed('ENTRY_POINT_NOT_FOUND', {
      processingStage: 'DETECT',
      detectionDetails: {
        gameType: 'HTML5',
        confidence: 0.5,
        evidence: [],
        entryPointCandidates: ['game.html', 'play/index.html'],
      },
    });
    api.getBuild.mockResolvedValue(build);
    api.updateBuild.mockResolvedValue(build);
    api.retryBuild.mockResolvedValue(sampleAdminBuild({ status: 'QUEUED', processingStage: null }));
    const user = renderPanel();
    const form = await screen.findByRole('form', { name: 'Set the start file' });
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    const select = within(form).getByRole('combobox', { name: 'Start file' });
    expect(select).toHaveProperty('value', 'game.html');
    await user.selectOptions(select, 'play/index.html');
    await user.click(within(form).getByRole('button', { name: 'Set start file and retry' }));

    expect(api.updateBuild).toHaveBeenCalledExactlyOnceWith(BUILD_GAME_ID, BUILD_ID, {
      entryPoint: 'play/index.html',
      updatedAt: build.updatedAt,
    });
    await waitFor(() => {
      expect(api.retryBuild).toHaveBeenCalledExactlyOnceWith(BUILD_GAME_ID, BUILD_ID);
    });
    expect(await screen.findByText('Waiting to be processed.')).toBeTruthy();
  });

  it('says so in a toast when the start file cannot be set, and does not retry', async () => {
    api.getBuild.mockResolvedValue(
      failed('ENTRY_POINT_NOT_FOUND', {
        detectionDetails: {
          gameType: 'HTML5',
          confidence: 0.5,
          evidence: [],
          entryPointCandidates: ['game.html'],
        },
      }),
    );
    api.updateBuild.mockRejectedValue(new Error('offline'));
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Set start file and retry' }));
    expect(await screen.findByText('The start file could not be set.')).toBeTruthy();
    expect(api.updateBuild).toHaveBeenCalledWith(BUILD_GAME_ID, BUILD_ID, {
      entryPoint: 'game.html',
      updatedAt: sampleAdminBuild().updatedAt,
    });
    expect(api.retryBuild).not.toHaveBeenCalled();
  });

  it('asks for another upload when the build has no HTML file at all', async () => {
    api.getBuild.mockResolvedValue(
      failed('ENTRY_POINT_NOT_FOUND', {
        detectionDetails: {
          gameType: 'HTML5',
          confidence: 0.5,
          evidence: [],
          entryPointCandidates: [],
        },
      }),
    );
    renderPanel();
    expect(
      await screen.findByText(
        'This build has no HTML file to start from. Upload a build that has one.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers no action to an admin who may not change the build', async () => {
    api.getBuild.mockResolvedValue(
      failed('ENTRY_POINT_NOT_FOUND', {
        detectionDetails: {
          gameType: 'HTML5',
          confidence: 0.5,
          evidence: [],
          entryPointCandidates: ['game.html'],
        },
      }),
    );
    renderPanel({ canChange: false });
    await screen.findByText('This build could not be processed.');
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Upload a different build' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Show log' })).toBeTruthy();
  });

  it('offers no new upload to an admin who may not upload, whatever the failure', async () => {
    api.getBuild.mockResolvedValueOnce(failed('INVALID_ARCHIVE'));
    renderPanel({ canChange: false });
    await screen.findByText('This build could not be processed.');
    expect(screen.queryByRole('link', { name: 'Upload a different build' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Show log' })).toBeTruthy();
  });

  it('hides Retry and the new upload from an admin who may not change the build', async () => {
    api.getBuild.mockResolvedValueOnce(failed('PROCESSING_ERROR'));
    renderPanel({ canChange: false, detailsHref: null });
    await screen.findByText('This build could not be processed.');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says when the build cannot be loaded, and loads it again on Try again', async () => {
    api.getBuild.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(sampleAdminBuild());
    const user = renderPanel();
    expect(await screen.findByText('We could not load this build')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('This version is ready.')).toBeTruthy();
  });

  it.each(['QUEUED', 'SCANNING', 'PROCESSING'] as const)(
    'offers Stop processing while the build is %s',
    async (status) => {
      api.getBuild.mockResolvedValue(sampleAdminBuild({ status, processingStage: null }));
      renderPanel();
      expect(await screen.findByRole('button', { name: 'Stop processing' })).toBeTruthy();
    },
  );

  it('offers no Stop processing while uploading, once asked, or to an admin who may not', async () => {
    api.getBuild.mockResolvedValueOnce(
      sampleAdminBuild({ status: 'UPLOADING', processingStage: null }),
    );
    renderPanel();
    await screen.findByText('Uploading.');
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();

    api.getBuild.mockResolvedValueOnce(
      sampleAdminBuild({ status: 'PROCESSING', processingStage: 'STORE', isCancelRequested: true }),
    );
    renderPanel();
    await screen.findByText(/Stopping, as asked\./);
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();

    api.getBuild.mockResolvedValueOnce(
      sampleAdminBuild({ status: 'QUEUED', processingStage: null }),
    );
    renderPanel({ canChange: false });
    await screen.findByText('Waiting to be processed.');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('stops a queued build, which can then be retried', async () => {
    api.getBuild.mockResolvedValue(sampleAdminBuild({ status: 'QUEUED', processingStage: null }));
    api.cancelBuild.mockResolvedValue(
      failed('CANCELLED', { processingStage: null, errorMessage: 'Cancelled by an admin.' }),
    );
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Stop processing' }));
    expect(api.cancelBuild).toHaveBeenCalledExactlyOnceWith(BUILD_GAME_ID, BUILD_ID);
    expect(await screen.findByText('The build was cancelled.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('says Stopping while the stop is on its way, and a failed stop in a toast', async () => {
    let fail: (error: Error) => void = () => undefined;
    api.getBuild.mockResolvedValue(
      sampleAdminBuild({ status: 'PROCESSING', processingStage: 'STORE' }),
    );
    api.cancelBuild.mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Stop processing' }));
    expect(screen.getByRole('button', { name: 'Stopping…' })).toHaveProperty('disabled', true);
    act(() => {
      fail(new Error('offline'));
    });
    expect(await screen.findByText('The build could not be stopped.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop processing' })).toHaveProperty(
      'disabled',
      false,
    );
  });
});
