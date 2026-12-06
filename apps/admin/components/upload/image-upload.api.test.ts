import type { AdminMediaAssetDetail, CompletedUpload } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UploadClient from '@/services/upload-client';
import type { UploadFileOptions } from '@/services/upload-client';

import {
  deleteMediaAsset,
  getMediaAsset,
  getUploadLimits,
  saveMediaAltText,
  StillProcessingError,
  uploadImage,
  waitUntilProcessed,
} from './image-upload.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: unknown, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: unknown, options: unknown) => Promise<unknown>
  >(),
  sendWithoutData: vi.fn<(method: string, path: string) => Promise<void>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const { uploadFile } = vi.hoisted(() => ({
  uploadFile: vi.fn<(options: UploadFileOptions) => Promise<CompletedUpload>>(),
}));
vi.mock('@/services/upload-client', async (importOriginal) => ({
  ...(await importOriginal<typeof UploadClient>()),
  uploadFile,
}));

function asset(status: AdminMediaAssetDetail['status']): AdminMediaAssetDetail {
  return {
    id: 'media-1',
    kind: 'IMAGE',
    status,
    url: status === 'READY' ? 'https://assets.example.test/m.webp' : null,
    width: 10,
    height: 10,
    altText: '',
    originalFileName: 'a.png',
    mimeType: 'image/png',
    sizeBytes: 5,
    title: 'a',
    variants: [],
    createdAt: '2026-12-06T10:00:00.000Z',
    updatedAt: '2026-12-06T10:00:00.000Z',
    usage: [],
  };
}

const noWait = vi.fn((_milliseconds: number, _signal: AbortSignal) => Promise.resolve());

beforeEach(() => {
  client.get.mockReset();
  client.send.mockReset();
  client.sendWithoutData.mockReset();
  uploadFile.mockReset();
  noWait.mockClear();
});

describe('the media calls', () => {
  it('read the limits and the asset, save the alt text and delete', async () => {
    const signal = new AbortController().signal;
    client.get.mockResolvedValue({});
    await getUploadLimits(signal);
    expect(client.get).toHaveBeenLastCalledWith('/upload-limits', expect.anything(), { signal });
    await getMediaAsset('a/b', signal);
    expect(client.get).toHaveBeenLastCalledWith('/media/a%2Fb', expect.anything(), { signal });
    await getMediaAsset('media-1');
    expect(client.get).toHaveBeenLastCalledWith('/media/media-1', expect.anything(), {});

    const body = { altText: 'A rocket', updatedAt: '2026-12-06T10:00:00.000Z' };
    await saveMediaAltText('media-1', body);
    expect(client.send).toHaveBeenCalledWith('PATCH', '/media/media-1', expect.anything(), {
      body,
    });
    await deleteMediaAsset('media-1');
    expect(client.sendWithoutData).toHaveBeenCalledWith('DELETE', '/media/media-1');
  });
});

describe('uploadImage', () => {
  it('opens a MEDIA session for the file and answers the new asset id', async () => {
    uploadFile.mockResolvedValue({
      uploadSessionId: 's-1',
      buildId: null,
      mediaAssetId: 'media-1',
    });
    const file = new File([new Uint8Array(7)], 'icon.png', { type: 'image/png' });
    const signal = new AbortController().signal;
    const onProgress = vi.fn();
    await expect(uploadImage({ file, mimeType: 'image/png', signal, onProgress })).resolves.toBe(
      'media-1',
    );
    expect(uploadFile).toHaveBeenCalledWith(
      expect.objectContaining({
        file,
        signal,
        onProgress,
        session: {
          purpose: 'MEDIA',
          kind: 'SINGLE_FILE',
          fileName: 'icon.png',
          mimeType: 'image/png',
          sizeBytes: 7,
        },
      }),
    );
  });

  it('fails when the API created no media asset', async () => {
    uploadFile.mockResolvedValue({ uploadSessionId: 's-1', buildId: null, mediaAssetId: null });
    const file = new File(['x'], 'icon.png', { type: 'image/png' });
    await expect(
      uploadImage({
        file,
        mimeType: 'image/png',
        signal: new AbortController().signal,
        onProgress: vi.fn(),
      }),
    ).rejects.toThrow('without a media asset');
  });
});

describe('waitUntilProcessed', () => {
  const signal = new AbortController().signal;

  it('asks until the asset is READY, pausing between asks', async () => {
    client.get
      .mockResolvedValueOnce(asset('PROCESSING'))
      .mockResolvedValueOnce(asset('PROCESSING'))
      .mockResolvedValueOnce(asset('READY'));
    const done = await waitUntilProcessed('media-1', signal, { pollMs: 50, wait: noWait });
    expect(done.status).toBe('READY');
    expect(client.get).toHaveBeenCalledTimes(3);
    expect(noWait.mock.calls).toEqual([
      [50, signal],
      [50, signal],
    ]);
  });

  it('answers a FAILED asset at once', async () => {
    client.get.mockResolvedValue(asset('FAILED'));
    await expect(waitUntilProcessed('media-1', signal, { wait: noWait })).resolves.toHaveProperty(
      'status',
      'FAILED',
    );
    expect(noWait).not.toHaveBeenCalled();
  });

  it('gives up after the timeout', async () => {
    client.get.mockResolvedValue(asset('PROCESSING'));
    await expect(
      waitUntilProcessed('media-1', signal, { pollMs: 10, timeoutMs: 30, wait: noWait }),
    ).rejects.toBeInstanceOf(StillProcessingError);
    // Asked at 0, 10, 20 and 30 ms.
    expect(client.get).toHaveBeenCalledTimes(4);
  });
});
