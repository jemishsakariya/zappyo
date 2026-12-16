import {
  ConnectionLostError,
  PartUploadError,
  UploadFailedError,
  UploadPausedError,
  type PartSender,
  type UploadProgress,
} from '@zappyo/upload-client';
import type { SignedUploadUrl, UploadSession, UploadSessionDetail } from '@zappyo/validation';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createApiClient } from './api-client';
import {
  FOLDER_FILE_CONTENT_TYPE,
  resumeFolder,
  uploadFolder,
  type FolderFile,
} from './folder-upload-client';

const SESSION_ID = '0190f0f0-0000-7000-8000-000000000011';
const GAME_ID = '0190f0f0-0000-7000-8000-000000000012';
const BUILD_ID = '0190f0f0-0000-7000-8000-000000000013';
const BASE = '/api/v1/admin';

type Call = { method: string; path: string; body: unknown };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const RelativePaths = z.object({ relativePaths: z.array(z.string()) });

/** A real API client over a stub `fetch` that plays the folder upload endpoints. */
function fakeApi(detail: Partial<UploadSessionDetail> = {}) {
  const calls: Call[] = [];
  let signCount = 0;
  const session: UploadSession = {
    id: SESSION_ID,
    purpose: 'GAME_BUILD',
    kind: 'FOLDER',
    status: 'OPEN',
    gameId: GAME_ID,
    fileName: 'my-game',
    declaredSizeBytes: 9,
    partSizeBytes: null,
    partCount: null,
    expiresAt: '2026-12-13T10:00:00.000Z',
    completedAt: null,
    createdAt: '2026-12-12T10:00:00.000Z',
  };
  const fetchStub = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = (input instanceof Request ? input.url : String(input)).slice(BASE.length);
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    const method = init.method ?? 'GET';
    calls.push({ method, path, body });
    if (path === '/upload-sessions') {
      return Promise.resolve(json(201, { data: session }));
    }
    if (method === 'GET') {
      const answer: UploadSessionDetail = {
        ...session,
        uploadedParts: [],
        uploadedFiles: [],
        ...detail,
      };
      return Promise.resolve(json(200, { data: answer }));
    }
    if (path.endsWith('/parts')) {
      signCount += 1;
      const urls: SignedUploadUrl[] = RelativePaths.parse(body).relativePaths.map(
        (relativePath) => ({
          partNumber: null,
          relativePath,
          url: `https://storage.test/${relativePath}?signed=${String(signCount)}`,
          expiresAt: '2026-12-12T10:15:00.000Z',
        }),
      );
      return Promise.resolve(json(200, { data: urls }));
    }
    if (method === 'DELETE') {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.resolve(
      json(202, { data: { uploadSessionId: SESSION_ID, buildId: BUILD_ID, mediaAssetId: null } }),
    );
  });
  const api = createApiClient({ baseUrl: BASE, fetch: fetchStub });
  api.setCsrfToken('token-1');
  return { api, calls };
}

const FILES: FolderFile[] = [
  { relativePath: 'my-game/index.html', file: new Blob(['<html>']) },
  { relativePath: 'my-game/js/game.js', file: new Blob(['go']) },
  { relativePath: 'my-game/a.png', file: new Blob(['p']) },
];

/** A sender that records each file's path, text and content type, with optional failures first. */
function recordingSender(answers: ((path: string) => Promise<string> | undefined)[] = []) {
  const sent: { path: string; text: string; contentType: string | undefined }[] = [];
  const sendPart: PartSender = async ({ url, body, onProgress, contentType }) => {
    const path = decodeURIComponent(new URL(url).pathname.slice(1));
    const answer = answers.shift()?.(path);
    if (answer !== undefined) {
      return answer;
    }
    sent.push({ path, text: await body.text(), contentType });
    onProgress(body.size);
    return '"etag"';
  };
  return { sent, sendPart };
}

const noWait = vi.fn((_milliseconds: number, _signal: AbortSignal) => Promise.resolve());

describe('uploadFolder', () => {
  it('opens the session with the manifest, sends each file as octet-stream and completes with {}', async () => {
    const { api, calls } = fakeApi();
    const { sent, sendPart } = recordingSender();
    const progress: UploadProgress[] = [];
    const opened = vi.fn();
    const result = await uploadFolder({
      api,
      gameId: GAME_ID,
      folderName: 'my-game',
      files: FILES,
      sendPart,
      onProgress: (each) => progress.push(each),
      onSessionOpened: opened,
    });

    expect(result.buildId).toBe(BUILD_ID);
    expect(calls[0]).toEqual({
      method: 'POST',
      path: '/upload-sessions',
      body: {
        purpose: 'GAME_BUILD',
        kind: 'FOLDER',
        gameId: GAME_ID,
        fileName: 'my-game',
        manifest: [
          { relativePath: 'my-game/index.html', sizeBytes: 6 },
          { relativePath: 'my-game/js/game.js', sizeBytes: 2 },
          { relativePath: 'my-game/a.png', sizeBytes: 1 },
        ],
      },
    });
    expect(opened).toHaveBeenCalledWith(expect.objectContaining({ id: SESSION_ID }));
    expect(calls[1]?.body).toEqual({
      relativePaths: ['my-game/index.html', 'my-game/js/game.js', 'my-game/a.png'],
    });
    expect(sent).toEqual([
      { path: 'my-game/index.html', text: '<html>', contentType: FOLDER_FILE_CONTENT_TYPE },
      { path: 'my-game/js/game.js', text: 'go', contentType: FOLDER_FILE_CONTENT_TYPE },
      { path: 'my-game/a.png', text: 'p', contentType: FOLDER_FILE_CONTENT_TYPE },
    ]);
    expect(FOLDER_FILE_CONTENT_TYPE).toBe('application/octet-stream');
    expect(calls.at(-1)).toEqual({
      method: 'POST',
      path: `/upload-sessions/${SESSION_ID}/complete`,
      body: {},
    });
    expect(progress[0]).toEqual({ sentBytes: 0, totalBytes: 9 });
    expect(progress.at(-1)).toEqual({ sentBytes: 9, totalBytes: 9 });
  });

  it('sends each file to exactly its signed URL', async () => {
    const { api } = fakeApi();
    const urls: string[] = [];
    await uploadFolder({
      api,
      gameId: GAME_ID,
      folderName: 'my-game',
      files: FILES.slice(0, 2),
      sendPart: ({ url, onProgress, body }) => {
        urls.push(url);
        onProgress(body.size);
        return Promise.resolve('"etag"');
      },
    });
    expect(urls).toEqual([
      'https://storage.test/my-game/index.html?signed=1',
      'https://storage.test/my-game/js/game.js?signed=1',
    ]);
  });

  it('counts a file as sent once storage has it, even without progress events', async () => {
    const { api } = fakeApi();
    const progress: UploadProgress[] = [];
    await uploadFolder({
      api,
      gameId: GAME_ID,
      folderName: 'my-game',
      files: FILES,
      sendPart: () => Promise.resolve('"etag"'),
      onProgress: (each) => progress.push(each),
    });
    expect(progress.map(({ sentBytes }) => sentBytes)).toEqual([0, 6, 8, 9]);
  });

  it('signs at most 100 paths at a time', async () => {
    const { api, calls } = fakeApi();
    const many = Array.from({ length: 150 }, (_, index) => ({
      relativePath: `my-game/f${String(index)}.js`,
      file: new Blob(['x']),
    }));
    const { sent, sendPart } = recordingSender();
    await uploadFolder({ api, gameId: GAME_ID, folderName: 'my-game', files: many, sendPart });
    const signed = calls.filter((call) => call.path.endsWith('/parts'));
    expect(signed.map((call) => RelativePaths.parse(call.body).relativePaths.length)).toEqual([
      100, 50,
    ]);
    expect(sent).toHaveLength(150);
  });

  it('sends a file again after a failed try, and signs it again once when its URL expired', async () => {
    const { api, calls } = fakeApi();
    const { sent, sendPart } = recordingSender([
      () => Promise.reject(new PartUploadError(503)),
      () => Promise.reject(new PartUploadError(403)),
    ]);
    await uploadFolder({
      api,
      gameId: GAME_ID,
      folderName: 'my-game',
      files: FILES.slice(0, 1),
      sendPart,
      wait: noWait,
      retryDelaysMs: [5],
    });
    expect(noWait.mock.calls.map(([delay]) => delay)).toEqual([5]);
    expect(calls.filter((call) => call.path.endsWith('/parts')).at(-1)?.body).toEqual({
      relativePaths: ['my-game/index.html'],
    });
    expect(sent).toHaveLength(1);
  });

  it('deletes the session when storage refuses a file', async () => {
    const { api, calls } = fakeApi();
    const { sendPart } = recordingSender([() => Promise.reject(new PartUploadError(400))]);
    await expect(
      uploadFolder({ api, gameId: GAME_ID, folderName: 'my-game', files: FILES, sendPart }),
    ).rejects.toBeInstanceOf(UploadFailedError);
    expect(calls.at(-1)).toEqual({
      method: 'DELETE',
      path: `/upload-sessions/${SESSION_ID}`,
      body: undefined,
    });
  });

  it('keeps the session when paused or when the connection drops', async () => {
    const paused = fakeApi();
    const controller = new AbortController();
    await expect(
      uploadFolder({
        api: paused.api,
        gameId: GAME_ID,
        folderName: 'my-game',
        files: FILES,
        signal: controller.signal,
        sendPart: recordingSender([
          () => {
            controller.abort(new UploadPausedError());
            return Promise.reject(new DOMException('Stopped', 'AbortError'));
          },
        ]).sendPart,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(paused.calls.some((call) => call.method === 'DELETE')).toBe(false);

    const dropped = fakeApi();
    const offline = () => Promise.reject(new PartUploadError(null));
    await expect(
      uploadFolder({
        api: dropped.api,
        gameId: GAME_ID,
        folderName: 'my-game',
        files: FILES,
        sendPart: recordingSender([offline, offline]).sendPart,
        wait: noWait,
        retryDelaysMs: [1],
      }),
    ).rejects.toBeInstanceOf(ConnectionLostError);
    expect(dropped.calls.some((call) => call.method === 'DELETE')).toBe(false);
  });

  it('deletes the session when cancelled', async () => {
    const { api, calls } = fakeApi();
    const controller = new AbortController();
    await expect(
      uploadFolder({
        api,
        gameId: GAME_ID,
        folderName: 'my-game',
        files: FILES,
        signal: controller.signal,
        sendPart: recordingSender([
          () => {
            controller.abort();
            return Promise.reject(new DOMException('Stopped', 'AbortError'));
          },
        ]).sendPart,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.at(-1)?.method).toBe('DELETE');
    expect(calls.some((call) => call.path.endsWith('/complete'))).toBe(false);
  });
});

describe('resumeFolder', () => {
  it('sends only the files storage does not hold yet', async () => {
    const { api, calls } = fakeApi({ uploadedFiles: ['my-game/index.html'] });
    const { sent, sendPart } = recordingSender();
    const progress: UploadProgress[] = [];
    await resumeFolder({
      api,
      uploadSessionId: SESSION_ID,
      files: FILES,
      sendPart,
      onProgress: (each) => progress.push(each),
    });
    expect(calls[0]).toEqual({
      method: 'GET',
      path: `/upload-sessions/${SESSION_ID}`,
      body: undefined,
    });
    expect(calls[1]?.body).toEqual({ relativePaths: ['my-game/js/game.js', 'my-game/a.png'] });
    expect(sent.map(({ path }) => path)).toEqual(['my-game/js/game.js', 'my-game/a.png']);
    expect(progress[0]).toEqual({ sentBytes: 6, totalBytes: 9 });
    expect(calls.at(-1)?.path).toBe(`/upload-sessions/${SESSION_ID}/complete`);
  });

  it('completes straight away when every file is there', async () => {
    const { api, calls } = fakeApi({
      uploadedFiles: FILES.map(({ relativePath }) => relativePath),
    });
    const progress: UploadProgress[] = [];
    await resumeFolder({
      api,
      uploadSessionId: SESSION_ID,
      files: FILES,
      sendPart: recordingSender().sendPart,
      onProgress: (each) => progress.push(each),
    });
    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST']);
    expect(progress.at(-1)).toEqual({ sentBytes: 9, totalBytes: 9 });
  });

  it('refuses a session that is no longer open', async () => {
    const { api } = fakeApi({ status: 'COMPLETED' });
    await expect(
      resumeFolder({
        api,
        uploadSessionId: SESSION_ID,
        files: FILES,
        sendPart: recordingSender().sendPart,
      }),
    ).rejects.toThrow(
      new UploadFailedError('This upload can no longer be resumed. Start it again.'),
    );
  });

  it('a resume that cannot reach the API is a lost connection', async () => {
    const api = createApiClient({
      baseUrl: BASE,
      fetch: vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    });
    await expect(
      resumeFolder({
        api,
        uploadSessionId: SESSION_ID,
        files: FILES,
        sendPart: recordingSender().sendPart,
      }),
    ).rejects.toMatchObject({ name: 'ConnectionLostError', uploadSessionId: SESSION_ID });
  });
});
