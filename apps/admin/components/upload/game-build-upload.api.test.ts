import type { CompletedUpload, UploadSession } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ResumeFolderOptions, UploadFolderOptions } from '@/services/folder-upload-client';
import type { ResumeFileOptions, UploadFileOptions } from '@/services/upload-client';

import { deleteUploadSession, resumeBuild, sendBuild } from './game-build-upload.api';

const client = vi.hoisted(() => ({
  sendWithoutData: vi.fn<(method: string, path: string) => Promise<void>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const sending = vi.hoisted(() => ({
  uploadFile: vi.fn<(options: UploadFileOptions) => Promise<CompletedUpload>>(),
  resumeFile: vi.fn<(options: ResumeFileOptions) => Promise<CompletedUpload>>(),
  uploadFolder: vi.fn<(options: UploadFolderOptions) => Promise<CompletedUpload>>(),
  resumeFolder: vi.fn<(options: ResumeFolderOptions) => Promise<CompletedUpload>>(),
}));
vi.mock('@/services/upload-client', () => ({
  uploadFile: sending.uploadFile,
  resumeFile: sending.resumeFile,
}));
vi.mock('@/services/folder-upload-client', () => ({
  uploadFolder: sending.uploadFolder,
  resumeFolder: sending.resumeFolder,
}));

function session(id: string): UploadSession {
  return {
    id,
    purpose: 'GAME_BUILD',
    kind: 'ZIP',
    status: 'OPEN',
    gameId: 'g-1',
    fileName: 'game.zip',
    declaredSizeBytes: 4,
    partSizeBytes: 4,
    partCount: 1,
    expiresAt: '2026-12-13T10:00:00.000Z',
    completedAt: null,
    createdAt: '2026-12-12T10:00:00.000Z',
  };
}

const COMPLETED: CompletedUpload = { uploadSessionId: 's-1', buildId: 'b-1', mediaAssetId: null };
const signal = new AbortController().signal;
const onProgress = vi.fn();
const file = new File(['zip!'], 'game.zip');
const folderFiles = [{ relativePath: 'game/index.html', file: new Blob(['<html>']) }];

beforeEach(() => {
  for (const mock of Object.values(sending)) {
    mock.mockReset().mockResolvedValue(COMPLETED);
  }
  client.sendWithoutData.mockReset().mockResolvedValue(undefined);
});

describe('sendBuild', () => {
  it('sends a ZIP through a resumable GAME_BUILD session and passes on its id', async () => {
    const opened = vi.fn();
    await expect(
      sendBuild({
        gameId: 'g-1',
        chosen: { kind: 'ZIP', file },
        signal,
        onProgress,
        onSessionOpened: opened,
      }),
    ).resolves.toBe(COMPLETED);
    const options = sending.uploadFile.mock.lastCall?.[0];
    expect(options).toMatchObject({
      api: client,
      file,
      session: {
        purpose: 'GAME_BUILD',
        kind: 'ZIP',
        gameId: 'g-1',
        fileName: 'game.zip',
        sizeBytes: 4,
      },
      signal,
      onProgress,
      resumable: true,
    });
    options?.onSessionOpened?.(session('s-9'));
    expect(opened).toHaveBeenCalledWith('s-9');
    expect(sending.uploadFolder).not.toHaveBeenCalled();
  });

  it('sends a folder through a folder session', async () => {
    const opened = vi.fn();
    await sendBuild({
      gameId: 'g-1',
      chosen: { kind: 'FOLDER', folderName: 'game', files: folderFiles },
      signal,
      onProgress,
      onSessionOpened: opened,
    });
    const options = sending.uploadFolder.mock.lastCall?.[0];
    expect(options).toMatchObject({
      api: client,
      gameId: 'g-1',
      folderName: 'game',
      files: folderFiles,
      signal,
      onProgress,
    });
    options?.onSessionOpened?.(session('s-8'));
    expect(opened).toHaveBeenCalledWith('s-8');
    expect(sending.uploadFile).not.toHaveBeenCalled();
  });
});

describe('resumeBuild', () => {
  it('resumes a ZIP or a folder from its session', async () => {
    await resumeBuild({
      uploadSessionId: 's-1',
      chosen: { kind: 'ZIP', file },
      signal,
      onProgress,
    });
    expect(sending.resumeFile).toHaveBeenCalledWith({
      api: client,
      uploadSessionId: 's-1',
      file,
      signal,
      onProgress,
      resumable: true,
    });
    await resumeBuild({
      uploadSessionId: 's-2',
      chosen: { kind: 'FOLDER', folderName: 'game', files: folderFiles },
      signal,
      onProgress,
    });
    expect(sending.resumeFolder).toHaveBeenCalledWith({
      api: client,
      uploadSessionId: 's-2',
      files: folderFiles,
      signal,
      onProgress,
    });
  });
});

describe('deleteUploadSession', () => {
  it('deletes the session', async () => {
    await deleteUploadSession('s-1');
    expect(client.sendWithoutData).toHaveBeenCalledWith('DELETE', '/upload-sessions/s-1');
  });
});
