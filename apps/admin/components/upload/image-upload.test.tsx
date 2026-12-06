import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminMediaAssetDetail, MediaUploadMimeType, UploadLimits } from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { createQueryClient } from '@/services/query-client';
import { UploadFailedError, type UploadProgress } from '@/services/upload-client';

import type * as ImageUploadApi from './image-upload.api';
import { StillProcessingError } from './image-upload.api';
import {
  ALT_TEXT_REQUIRED_MESSAGE,
  ImageUpload,
  type ImageUploadProps,
  type ImageUploadValue,
} from './image-upload';

type UploadArguments = {
  file: File;
  mimeType: MediaUploadMimeType;
  signal: AbortSignal;
  onProgress: (progress: UploadProgress) => void;
};

const api = vi.hoisted(() => ({
  getUploadLimits: vi.fn<() => Promise<UploadLimits>>(),
  getMediaAsset: vi.fn<(id: string) => Promise<AdminMediaAssetDetail>>(),
  updateMediaAsset:
    vi.fn<
      (id: string, body: { altText: string; updatedAt: string }) => Promise<AdminMediaAssetDetail>
    >(),
  deleteMediaAsset: vi.fn<(id: string) => Promise<void>>(),
  uploadImage: vi.fn<(options: UploadArguments) => Promise<string>>(),
  waitUntilProcessed: vi.fn<(id: string, signal: AbortSignal) => Promise<AdminMediaAssetDetail>>(),
}));
vi.mock('./image-upload.api', async (importOriginal) => ({
  ...(await importOriginal<typeof ImageUploadApi>()),
  getUploadLimits: api.getUploadLimits,
  uploadImage: api.uploadImage,
  waitUntilProcessed: api.waitUntilProcessed,
}));
vi.mock('@/components/media/media.api', () => ({
  getMediaAsset: api.getMediaAsset,
  updateMediaAsset: api.updateMediaAsset,
  deleteMediaAsset: api.deleteMediaAsset,
}));

const LIMITS: UploadLimits = {
  maxArchiveBytes: 1024 ** 3,
  maxExtractedBytes: 2 * 1024 ** 3,
  maxFileCount: 5000,
  maxSingleFileBytes: 100 * 1024 ** 2,
  maxMediaBytes: 2048,
};

function asset(overrides: Partial<AdminMediaAssetDetail> = {}): AdminMediaAssetDetail {
  return {
    id: 'media-1',
    kind: 'IMAGE',
    status: 'READY',
    url: 'https://assets.example.test/media/media-1/1280.webp',
    width: 1024,
    height: 1024,
    altText: '',
    originalFileName: 'icon.png',
    mimeType: 'image/png',
    sizeBytes: 1000,
    title: 'icon',
    variants: [],
    createdAt: '2026-12-06T10:00:00.000Z',
    updatedAt: '2026-12-06T10:00:05.000Z',
    usage: [],
    ...overrides,
  };
}

function png(name = 'icon.png', size = 1000): File {
  return new File([new Uint8Array(size)], name, { type: 'image/png' });
}

const createObjectURL = vi.fn<(file: Blob) => string>();
const revokeObjectURL = vi.fn<(url: string) => void>();
const changes = vi.fn<(value: ImageUploadValue | null) => void>();

/** Holds the value like a form would, so the widget sees its own changes. */
function Harness(
  props: Partial<ImageUploadProps> & { initial?: ImageUploadValue | null },
): JSX.Element {
  const [value, setValue] = useState<ImageUploadValue | null>(props.initial ?? null);
  return (
    <ImageUpload
      label="Icon"
      minSize={{ width: 512, height: 512 }}
      shapeHint="Square"
      {...props}
      value={value}
      onChange={(next) => {
        changes(next);
        setValue(next);
      }}
    />
  );
}

function renderWidget(
  props: Partial<ImageUploadProps> & { initial?: ImageUploadValue | null } = {},
): ReturnType<typeof userEvent.setup> {
  const client = createQueryClient();
  // The panel's own cache settings (30 s fresh), without retries.
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retry: false } });
  render(
    <QueryClientProvider client={client}>
      <Harness {...props} />
    </QueryClientProvider>,
  );
  return userEvent.setup({ applyAccept: false });
}

function fileInput(): HTMLInputElement {
  const input = document.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('no file input');
  }
  return input;
}

/** The arguments of the latest `uploadImage` call. */
function lastUpload(): UploadArguments {
  const call = api.uploadImage.mock.lastCall;
  if (call === undefined) {
    throw new Error('nothing was uploaded');
  }
  return call[0];
}

/** An upload that waits until the test settles it, and rejects when the widget cancels it. */
function pendingUpload(): { finish: (id: string) => void } {
  let finish: (id: string) => void = () => undefined;
  api.uploadImage.mockImplementationOnce(
    ({ signal }) =>
      new Promise((resolve, reject) => {
        finish = resolve;
        signal.addEventListener('abort', () => {
          reject(new DOMException('cancelled', 'AbortError'));
        });
      }),
  );
  return { finish: (id) => finish(id) };
}

beforeEach(() => {
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  changes.mockReset();
  api.getUploadLimits.mockResolvedValue(LIMITS);
  api.getMediaAsset.mockResolvedValue(asset());
  api.deleteMediaAsset.mockResolvedValue(undefined);
  let previews = 0;
  createObjectURL.mockReset().mockImplementation(() => {
    previews += 1;
    return `blob:preview-${String(previews)}`;
  });
  revokeObjectURL.mockReset();
  vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ImageUpload before a file is picked', () => {
  it('shows the formats, the size limit and the required size first', async () => {
    renderWidget();
    const rules = await screen.findByText(
      'PNG, JPEG, WebP, AVIF or GIF, up to 2 KB. At least 512 × 512 px. Square.',
    );
    const choose = screen.getByRole('button', { name: 'Choose image' });
    expect(choose.getAttribute('aria-describedby')).toBe(rules.id);
    expect(screen.getByRole('group', { name: 'Icon' })).toBeDefined();
    expect(fileInput().accept).toBe('image/png,image/jpeg,image/webp,image/avif,image/gif');
  });

  it('waits for the limits before a file can be chosen, and offers Retry when they fail', async () => {
    api.getUploadLimits.mockRejectedValueOnce(new Error('offline'));
    const user = renderWidget();
    expect(screen.getByText('Loading the upload limits…')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Choose image' })).toHaveProperty('disabled', true);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The upload limits could not be loaded.',
    );
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/up to 2 KB/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Choose image' })).toHaveProperty('disabled', false);
  });
});

describe('ImageUpload refusing a file before upload', () => {
  it('refuses a file that is not an image, naming the formats', async () => {
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), new File(['hello'], 'notes.txt', { type: 'text/plain' }));
    expect(screen.getByRole('alert').textContent).toBe(
      '“notes.txt” is not an image the media library takes. Use PNG, JPEG, WebP, AVIF or GIF.',
    );
    expect(api.uploadImage).not.toHaveBeenCalled();
  });

  it('refuses an SVG, which is not taken at launch', async () => {
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }));
    expect(screen.getByRole('alert').textContent).toContain('is not an image');
    expect(api.uploadImage).not.toHaveBeenCalled();
  });

  it('refuses a file over the limit and shows the limit', async () => {
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png('huge.png', 3 * 1024));
    expect(screen.getByRole('alert').textContent).toBe(
      '“huge.png” is 3 KB. The largest image allowed is 2 KB.',
    );
    expect(api.uploadImage).not.toHaveBeenCalled();
  });

  it('takes a file exactly at the limit', async () => {
    api.uploadImage.mockResolvedValue('media-1');
    api.waitUntilProcessed.mockResolvedValue(asset());
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png('edge.png', 2048));
    expect(api.uploadImage).toHaveBeenCalledTimes(1);
  });

  it('refuses an empty file', async () => {
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png('empty.png', 0));
    expect(screen.getByRole('alert').textContent).toBe('“empty.png” is empty.');
  });

  it('refuses more than one dropped file', async () => {
    renderWidget();
    await screen.findByText(/up to 2 KB/);
    fireEvent.drop(screen.getByTestId('image-drop-area'), {
      dataTransfer: { files: [png('a.png'), png('b.png')] },
    });
    expect(screen.getByRole('alert').textContent).toBe('Choose one image at a time.');
    expect(api.uploadImage).not.toHaveBeenCalled();
  });
});

describe('ImageUpload sending and processing', () => {
  it('shows the preview and progress, waits for processing, then gives the asset', async () => {
    const upload = pendingUpload();
    let processed: (value: AdminMediaAssetDetail) => void = () => undefined;
    api.waitUntilProcessed.mockImplementation(
      () =>
        new Promise((resolve) => {
          processed = resolve;
        }),
    );
    renderWidget();
    await screen.findByText(/up to 2 KB/);
    const file = png();
    fireEvent.drop(screen.getByTestId('image-drop-area'), { dataTransfer: { files: [file] } });

    expect(lastUpload().file).toBe(file);
    expect(lastUpload().mimeType).toBe('image/png');
    const bar = screen.getByRole('progressbar', { name: 'Uploading icon.png' });
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    expect(document.querySelector('img')?.getAttribute('src')).toBe('blob:preview-1');

    lastUpload().onProgress({ sentBytes: 250, totalBytes: 1000 });
    await waitFor(() => {
      expect(bar.getAttribute('aria-valuenow')).toBe('25');
    });
    expect(screen.getByText('25%')).toBeDefined();

    upload.finish('media-1');
    expect(await screen.findByRole('status')).toHaveProperty(
      'textContent',
      'Processing the image…',
    );
    expect(api.waitUntilProcessed).toHaveBeenCalledWith('media-1', expect.any(AbortSignal));

    processed(asset());
    await waitFor(() => {
      expect(changes).toHaveBeenCalledWith({
        mediaAssetId: 'media-1',
        url: 'https://assets.example.test/media/media-1/1280.webp',
        altText: '',
      });
    });
    // No alt text yet, so the image is decorative until the admin writes one.
    expect(await screen.findByRole('presentation')).toHaveProperty(
      'src',
      'https://assets.example.test/media/media-1/1280.webp',
    );
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
    // The processed asset is already in the cache: the alt text field does not load it again.
    expect(screen.getByLabelText('Alt text')).toBeDefined();
    expect(api.getMediaAsset).not.toHaveBeenCalled();
  });

  it('shows a failure with Try again, which sends the same file again', async () => {
    api.uploadImage.mockRejectedValueOnce(
      new UploadFailedError('The file could not be sent. Check your connection and try again.'),
    );
    api.uploadImage.mockResolvedValueOnce('media-1');
    api.waitUntilProcessed.mockResolvedValue(asset());
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    const file = png();
    await user.upload(fileInput(), file);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'The file could not be sent. Check your connection and try again.',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(changes).toHaveBeenCalledTimes(1);
    });
    expect(api.uploadImage).toHaveBeenCalledTimes(2);
    expect(lastUpload().file).toBe(file);
    // The preview of the first try is kept for the second.
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('shows the API message when the API refuses the upload', async () => {
    api.uploadImage.mockRejectedValueOnce(
      new ApiError({
        status: 413,
        code: 'UPLOAD_TOO_LARGE',
        message: 'This file is larger than the limit.',
        requestId: 'req-1',
      }),
    );
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This file is larger than the limit.',
    );
  });

  it('shows a plain message for an unexpected error', async () => {
    api.uploadImage.mockRejectedValueOnce(new TypeError('boom'));
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The image could not be uploaded. Please try again.',
    );
  });

  it('Cancel stops the upload and goes back to the drop area without an error', async () => {
    pendingUpload();
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png());
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(lastUpload().signal.aborted).toBe(true);
    expect(await screen.findByTestId('image-drop-area')).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(changes).not.toHaveBeenCalled();
  });

  it('leaving the screen stops the upload', async () => {
    pendingUpload();
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png());
    expect(lastUpload().signal.aborted).toBe(false);
    cleanup();
    expect(lastUpload().signal.aborted).toBe(true);
  });

  it('asks before the tab closes while an upload runs', async () => {
    pendingUpload();
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png());
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
  });

  it('refuses an image the worker could not read, deletes it, and offers no Try again', async () => {
    api.uploadImage.mockResolvedValue('media-1');
    api.waitUntilProcessed.mockResolvedValue(asset({ status: 'FAILED', url: null }));
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This file could not be read as an image. Export it again or choose another file.',
    );
    expect(api.deleteMediaAsset).toHaveBeenCalledWith('media-1');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Choose another image' })).toBeDefined();
    expect(changes).not.toHaveBeenCalled();
  });

  it('refuses an image smaller than the required size and deletes it', async () => {
    api.uploadImage.mockResolvedValue('media-1');
    api.waitUntilProcessed.mockResolvedValue(asset({ width: 600, height: 300 }));
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This image is 600 × 300 px. Use one of at least 512 × 512 px.',
    );
    expect(api.deleteMediaAsset).toHaveBeenCalledWith('media-1');
    expect(changes).not.toHaveBeenCalled();
  });

  it('refuses an image too narrow for the required size', async () => {
    api.uploadImage.mockResolvedValue('media-1');
    api.waitUntilProcessed.mockResolvedValue(asset({ width: 300, height: 600 }));
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This image is 300 × 600 px. Use one of at least 512 × 512 px.',
    );
  });

  it('takes an image exactly at the required size', async () => {
    api.uploadImage.mockResolvedValue('media-1');
    api.waitUntilProcessed.mockResolvedValue(asset({ width: 512, height: 512 }));
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png());
    await waitFor(() => {
      expect(changes).toHaveBeenCalledTimes(1);
    });
    expect(api.deleteMediaAsset).not.toHaveBeenCalled();
  });

  it('says so when processing takes too long, without Try again', async () => {
    api.uploadImage.mockResolvedValue('media-1');
    api.waitUntilProcessed.mockRejectedValue(new StillProcessingError());
    const user = renderWidget();
    await screen.findByText(/up to 2 KB/);
    await user.upload(fileInput(), png());
    expect((await screen.findByRole('alert')).textContent).toContain(
      'taking longer than usual to process',
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});

describe('ImageUpload with an image', () => {
  const VALUE: ImageUploadValue = {
    mediaAssetId: 'media-1',
    url: 'https://assets.example.test/media/media-1/1280.webp',
    altText: 'A red rocket',
  };

  it('shows the image from the media host with its alt text', async () => {
    api.getMediaAsset.mockResolvedValue(asset({ altText: 'A red rocket' }));
    renderWidget({ initial: VALUE });
    expect(screen.getByRole('img', { name: 'A red rocket' }).getAttribute('src')).toBe(VALUE.url);
    expect(screen.getByLabelText('Alt text')).toHaveProperty('value', 'A red rocket');
    await waitFor(() => {
      expect(api.getMediaAsset).toHaveBeenCalledWith('media-1', expect.any(AbortSignal));
    });
  });

  it('requires the alt text where the field says so, on leaving the field', async () => {
    api.getMediaAsset.mockResolvedValue(asset({ altText: 'A red rocket' }));
    const user = renderWidget({ initial: VALUE, altTextRequired: true });
    const field = screen.getByLabelText('Alt text (required)');
    expect(field.getAttribute('aria-required')).toBe('true');
    await user.clear(field);
    await user.tab();
    expect(screen.getByText(ALT_TEXT_REQUIRED_MESSAGE)).toBeDefined();
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')).toBe(`${field.id}-error`);
    expect(api.updateMediaAsset).not.toHaveBeenCalled();
  });

  it('does not require the alt text unless asked', async () => {
    api.getMediaAsset.mockResolvedValue(asset({ altText: 'A red rocket' }));
    api.updateMediaAsset.mockResolvedValue(asset({ altText: '' }));
    const user = renderWidget({ initial: VALUE });
    await waitFor(() => {
      expect(api.getMediaAsset).toHaveBeenCalled();
    });
    const field = screen.getByLabelText('Alt text');
    expect(field.getAttribute('aria-required')).toBeNull();
    await user.clear(field);
    await user.tab();
    expect(screen.queryByText(ALT_TEXT_REQUIRED_MESSAGE)).toBeNull();
  });

  it('saves a changed alt text on leaving the field, with the loaded updatedAt', async () => {
    api.getMediaAsset.mockResolvedValue(asset({ altText: 'A red rocket' }));
    api.updateMediaAsset.mockResolvedValue(asset({ altText: 'A red rocket taking off' }));
    const user = renderWidget({ initial: VALUE });
    await waitFor(() => {
      expect(api.getMediaAsset).toHaveBeenCalled();
    });
    const field = screen.getByLabelText('Alt text');
    await user.type(field, ' taking off  ');
    await user.tab();
    await waitFor(() => {
      expect(api.updateMediaAsset).toHaveBeenCalledWith('media-1', {
        altText: 'A red rocket taking off',
        updatedAt: '2026-12-06T10:00:05.000Z',
      });
    });
    await waitFor(() => {
      expect(changes).toHaveBeenCalledWith({ ...VALUE, altText: 'A red rocket taking off' });
    });
  });

  it('does not save an unchanged alt text', async () => {
    api.getMediaAsset.mockResolvedValue(asset({ altText: 'A red rocket' }));
    const user = renderWidget({ initial: VALUE });
    await waitFor(() => {
      expect(api.getMediaAsset).toHaveBeenCalled();
    });
    await user.click(screen.getByLabelText('Alt text'));
    await user.tab();
    expect(api.updateMediaAsset).not.toHaveBeenCalled();
  });

  it('shows why the alt text was not saved, and reloads the asset', async () => {
    api.getMediaAsset.mockResolvedValue(asset({ altText: 'A red rocket' }));
    api.updateMediaAsset.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'STALE_UPDATE',
        message: 'Someone else changed this file. Reload it and try again.',
        requestId: 'req-2',
      }),
    );
    const user = renderWidget({ initial: VALUE });
    await waitFor(() => {
      expect(api.getMediaAsset).toHaveBeenCalledTimes(1);
    });
    await user.type(screen.getByLabelText('Alt text'), '!');
    await user.tab();
    expect(
      await screen.findByText('Someone else changed this file. Reload it and try again.'),
    ).toBeDefined();
    await waitFor(() => {
      expect(api.getMediaAsset).toHaveBeenCalledTimes(2);
    });
    expect(changes).not.toHaveBeenCalled();
  });

  it('shows the alt text of a value the form swaps in', () => {
    api.getMediaAsset.mockImplementation((id) => Promise.resolve(asset({ id })));
    const client = createQueryClient();
    const props = { label: 'Icon', onChange: changes };
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <ImageUpload {...props} value={VALUE} />
      </QueryClientProvider>,
    );
    expect(screen.getByLabelText('Alt text')).toHaveProperty('value', 'A red rocket');
    rerender(
      <QueryClientProvider client={client}>
        <ImageUpload
          {...props}
          value={{ mediaAssetId: 'media-9', url: VALUE.url, altText: 'A blue boat' }}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByLabelText('Alt text')).toHaveProperty('value', 'A blue boat');
  });

  it('Remove clears the value', async () => {
    const user = renderWidget({ initial: VALUE });
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(changes).toHaveBeenCalledWith(null);
    expect(screen.getByTestId('image-drop-area')).toBeDefined();
  });

  it('Replace uploads a new image in place of the old one', async () => {
    api.uploadImage.mockResolvedValue('media-2');
    api.waitUntilProcessed.mockResolvedValue(
      asset({ id: 'media-2', url: 'https://assets.example.test/media/media-2/1280.webp' }),
    );
    api.getMediaAsset.mockImplementation((id) =>
      Promise.resolve(asset({ id, altText: id === 'media-1' ? 'A red rocket' : '' })),
    );
    const user = renderWidget({ initial: VALUE });
    await screen.findByText(/up to 2 KB/);
    expect(screen.getByRole('button', { name: 'Replace' })).toBeDefined();
    await user.upload(fileInput(), png('new.png'));
    await waitFor(() => {
      expect(changes).toHaveBeenCalledWith({
        mediaAssetId: 'media-2',
        url: 'https://assets.example.test/media/media-2/1280.webp',
        altText: '',
      });
    });
    expect(screen.getByLabelText('Alt text')).toHaveProperty('value', '');
  });
});
