import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConnectionLostError, UploadFailedError } from '@zappyo/upload-client';
import type { CompletedSubmissionUpload, SubmissionFileRole } from '@zappyo/validation';

import { abortSubmissionUpload, removeSubmissionFile } from '@/services/submissions.service';

import { resumeSubmissionFile, uploadSubmissionFile } from '../lib/submission-upload-api';
import { useSubmissionUploads } from './use-submission-uploads';

vi.mock('@/services/submissions.service', () => ({
  abortSubmissionUpload: vi.fn(),
  removeSubmissionFile: vi.fn(),
}));
vi.mock('../lib/submission-upload-api', () => ({
  uploadSubmissionFile: vi.fn(),
  resumeSubmissionFile: vi.fn(),
}));

const ACCESS = {
  submissionId: '0195f2a0-0000-7000-8000-000000000001',
  uploadToken: 't'.repeat(43),
};
const SESSION_ID = '0195f2a0-0000-7000-8000-0000000000aa';

/** One upload the test finishes: like the client, it stops with the abort reason when aborted. */
type Transfer = {
  progress: (sentBytes: number) => void;
  complete: (fileId: string) => void;
  fail: (error: unknown) => void;
  signal: AbortSignal;
};

const transfers: Transfer[] = [];

type TransferOptions = {
  role?: SubmissionFileRole;
  signal: AbortSignal;
  onProgress: (progress: { sentBytes: number; totalBytes: number }) => void;
  onSessionOpened: (session: { id: string; partSizeBytes: number; partCount: number }) => void;
};

function startTransfer(options: TransferOptions): Promise<CompletedSubmissionUpload> {
  options.onSessionOpened({ id: SESSION_ID, partSizeBytes: 16 * 1024 * 1024, partCount: 1 });
  return new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => {
      reject(options.signal.reason instanceof Error ? options.signal.reason : new Error('aborted'));
    });
    transfers.push({
      signal: options.signal,
      progress: (sentBytes) => {
        options.onProgress({ sentBytes, totalBytes: 100 });
      },
      complete: (fileId) => {
        resolve({ uploadSessionId: SESSION_ID, fileId, role: options.role ?? 'GAME_ZIP' });
      },
      fail: reject,
    });
  });
}

function lastTransfer(): Transfer {
  const transfer = transfers.at(-1);
  if (transfer === undefined) {
    throw new Error('No upload started.');
  }
  return transfer;
}

function file(name: string, type = ''): File {
  return new File([new Uint8Array(100)], name, { type });
}

function renderUploads(existing: Parameters<typeof useSubmissionUploads>[1] = []) {
  return renderHook(() => useSubmissionUploads(ACCESS, existing));
}

beforeEach(() => {
  transfers.length = 0;
  vi.mocked(uploadSubmissionFile).mockImplementation((options) => startTransfer(options));
  vi.mocked(resumeSubmissionFile).mockImplementation((options) => startTransfer(options));
  vi.mocked(abortSubmissionUpload).mockResolvedValue();
  vi.mocked(removeSubmissionFile).mockResolvedValue();
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('useSubmissionUploads', () => {
  it('starts a chosen file at once, shows its progress and ends with its file', async () => {
    const { result } = renderUploads();
    act(() => {
      result.current.add('GAME_ZIP', file('game.zip'));
    });
    expect(result.current.entries[0]).toMatchObject({ fileName: 'game.zip', stage: 'sending' });
    expect(result.current.isBusy).toBe(true);
    expect(vi.mocked(uploadSubmissionFile).mock.calls[0]?.[0]).toMatchObject({
      access: ACCESS,
      role: 'GAME_ZIP',
    });

    act(() => {
      lastTransfer().progress(40);
    });
    expect(result.current.entries[0]?.sentBytes).toBe(40);

    await act(async () => {
      lastTransfer().complete('file-1');
      await Promise.resolve();
    });
    expect(result.current.entries[0]).toMatchObject({ stage: 'done', fileId: 'file-1' });
    expect(result.current.isBusy).toBe(false);
  });

  it('pauses with the session kept, then resumes it', async () => {
    const { result } = renderUploads();
    act(() => {
      result.current.add('GAME_ZIP', file('game.zip'));
    });
    const key = result.current.entries[0]?.key ?? '';
    await act(async () => {
      result.current.pause(key);
      await Promise.resolve();
    });
    expect(result.current.entries[0]?.stage).toBe('paused');
    expect(abortSubmissionUpload).not.toHaveBeenCalled();

    act(() => {
      result.current.resume(key);
    });
    expect(result.current.entries[0]?.stage).toBe('sending');
    expect(vi.mocked(resumeSubmissionFile).mock.calls[0]?.[0]).toMatchObject({
      uploadSessionId: SESSION_ID,
    });
    await act(async () => {
      lastTransfer().complete('file-1');
      await Promise.resolve();
    });
    expect(result.current.entries[0]?.stage).toBe('done');
  });

  it('waits after a lost connection and carries on when the browser is back online', async () => {
    const { result } = renderUploads();
    act(() => {
      result.current.add('ICON', file('icon.png', 'image/png'));
    });
    await act(async () => {
      lastTransfer().fail(new ConnectionLostError(SESSION_ID));
      await Promise.resolve();
    });
    expect(result.current.entries[0]?.stage).toBe('reconnecting');
    expect(result.current.isBusy).toBe(true);

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(resumeSubmissionFile).toHaveBeenCalledTimes(1);
    expect(result.current.entries[0]?.stage).toBe('sending');
  });

  it('cancels an upload on its way: the entry goes', async () => {
    const { result } = renderUploads();
    act(() => {
      result.current.add('GAME_ZIP', file('game.zip'));
    });
    const key = result.current.entries[0]?.key ?? '';
    await act(async () => {
      result.current.cancel(key);
      await Promise.resolve();
    });
    expect(lastTransfer().signal.aborted).toBe(true);
    expect(result.current.entries).toEqual([]);
  });

  it('cancels a paused upload by deleting its session', async () => {
    const { result } = renderUploads();
    act(() => {
      result.current.add('GAME_ZIP', file('game.zip'));
    });
    const key = result.current.entries[0]?.key ?? '';
    await act(async () => {
      result.current.pause(key);
      await Promise.resolve();
    });
    act(() => {
      result.current.cancel(key);
    });
    expect(abortSubmissionUpload).toHaveBeenCalledWith(
      { submissionId: ACCESS.submissionId, uploadToken: ACCESS.uploadToken },
      SESSION_ID,
    );
    expect(result.current.entries).toEqual([]);
  });

  it('shows why an upload failed and starts it over on Try again', async () => {
    const { result } = renderUploads();
    act(() => {
      result.current.add('GAME_ZIP', file('game.zip'));
    });
    await act(async () => {
      lastTransfer().fail(new UploadFailedError('The file could not be sent.'));
      await Promise.resolve();
    });
    expect(result.current.entries[0]).toMatchObject({
      stage: 'failed',
      message: 'The file could not be sent.',
    });
    expect(result.current.isBusy).toBe(false);

    act(() => {
      result.current.retry(result.current.entries[0]?.key ?? '');
    });
    expect(uploadSubmissionFile).toHaveBeenCalledTimes(2);
    expect(result.current.entries[0]?.stage).toBe('sending');
  });

  it('replaces the earlier icon once a new one is complete', async () => {
    const { result } = renderUploads([
      { id: 'old-icon', role: 'ICON', fileName: 'old.png', sizeBytes: 10 },
      { id: 'shot', role: 'SCREENSHOT', fileName: 'shot.png', sizeBytes: 10 },
    ]);
    expect(result.current.entries.map((entry) => entry.stage)).toEqual(['done', 'done']);
    act(() => {
      result.current.add('ICON', file('new.png', 'image/png'));
    });
    expect(result.current.entries).toHaveLength(3);
    await act(async () => {
      lastTransfer().complete('new-icon');
      await Promise.resolve();
    });
    expect(result.current.entries.map((entry) => entry.fileName)).toEqual(['shot.png', 'new.png']);
  });

  it('removes an uploaded file through the API', async () => {
    const { result } = renderUploads([
      { id: 'shot', role: 'SCREENSHOT', fileName: 'shot.png', sizeBytes: 10 },
    ]);
    await act(async () => {
      await result.current.remove('shot');
    });
    expect(removeSubmissionFile).toHaveBeenCalledWith(ACCESS, 'shot');
    expect(result.current.entries).toEqual([]);
  });

  it('stops what is on its way when the page is left', () => {
    const { result, unmount } = renderUploads();
    act(() => {
      result.current.add('GAME_ZIP', file('game.zip'));
    });
    unmount();
    expect(lastTransfer().signal.aborted).toBe(true);
  });
});
