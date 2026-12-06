'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ImageUp } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type JSX,
} from 'react';

import { Button, cn, errorId, Field, hintId, Input } from '@zappyo/ui';
import type { AdminMediaAssetDetail, MediaUploadMimeType } from '@zappyo/validation';

import { deleteMediaAsset } from '@/components/media/media.api';
import { mediaKeys, useMediaAsset, useUpdateMediaAsset } from '@/components/media/media.queries';
import { useUnsavedGuard } from '@/hooks/use-unsaved-guard';
import { formatFileSize } from '@/lib/format';
import { isApiError } from '@/services/api-error';
import { UploadFailedError } from '@/services/upload-client';

import { StillProcessingError, uploadImage, waitUntilProcessed } from './image-upload.api';
import { useUploadLimits } from './image-upload.queries';

/*
 * The image upload widget (kyp/adminpanel/ui-ux.md section 11): the rules first (formats, the largest size,
 * the size the image should have), then a drop area and a button. A file that breaks a rule is refused
 * before anything is sent. The image goes straight to storage (AD-0005, AD-0009) with a preview and a
 * progress bar, then the widget waits for the worker to make its variants and shows it from the media
 * host. The alt text is saved on the media asset when the field is left.
 */

/** The image formats the media library accepts, in the order they are named. Videos come later. */
export const IMAGE_FORMATS: readonly { mimeType: MediaUploadMimeType; name: string }[] = [
  { mimeType: 'image/png', name: 'PNG' },
  { mimeType: 'image/jpeg', name: 'JPEG' },
  { mimeType: 'image/webp', name: 'WebP' },
  { mimeType: 'image/avif', name: 'AVIF' },
  { mimeType: 'image/gif', name: 'GIF' },
];

const FORMAT_NAMES = `${IMAGE_FORMATS.slice(0, -1)
  .map((format) => format.name)
  .join(', ')} or ${IMAGE_FORMATS.at(-1)?.name ?? ''}`;

export const UPLOAD_IN_PROGRESS_MESSAGE = 'An upload is in progress. Leave this page and stop it?';
export const ALT_TEXT_REQUIRED_MESSAGE = 'Describe the image for people who cannot see it.';
const GENERIC_FAILURE = 'The image could not be uploaded. Please try again.';
const PROCESSING_FAILED =
  'This file could not be read as an image. Export it again or choose another file.';

export type ImageUploadValue = { mediaAssetId: string; url: string; altText: string };

export type ImageSize = { width: number; height: number };

export type ImageUploadProps = {
  label: string;
  /** The smallest size the image may have. Shown before a file is picked and checked once it is processed. */
  minSize?: ImageSize | undefined;
  /** Shown with the rules, e.g. "Square". */
  shapeHint?: string | undefined;
  altTextRequired?: boolean | undefined;
  value: ImageUploadValue | null;
  onChange: (value: ImageUploadValue | null) => void;
};

/** Where the widget is: nothing going on, sending, waiting for the worker, or stopped by a problem. */
type Stage =
  | { name: 'idle'; refusal: string | null }
  | { name: 'uploading'; file: File; previewUrl: string; percent: number }
  | { name: 'processing'; file: File; previewUrl: string }
  | { name: 'failed'; file: File; previewUrl: string; message: string; canRetry: boolean };

/** The type the file declares, when the media library takes it. */
function imageTypeOf(file: File): MediaUploadMimeType | null {
  return IMAGE_FORMATS.find((format) => format.mimeType === file.type)?.mimeType ?? null;
}

/** Why `file` cannot be sent, or `null` when it may be. */
export function refusalOf(file: File, maxBytes: number): string | null {
  if (imageTypeOf(file) === null) {
    return `“${file.name}” is not an image the media library takes. Use ${FORMAT_NAMES}.`;
  }
  if (file.size === 0) {
    return `“${file.name}” is empty.`;
  }
  if (file.size > maxBytes) {
    return `“${file.name}” is ${formatFileSize(file.size)}. The largest image allowed is ${formatFileSize(maxBytes)}.`;
  }
  return null;
}

function sizeText({ width, height }: ImageSize): string {
  return `${String(width)} × ${String(height)} px`;
}

/** Why a processed image is too small, or `null`. */
function tooSmall(asset: AdminMediaAssetDetail, minSize: ImageSize | undefined): string | null {
  if (minSize === undefined || asset.width === null || asset.height === null) {
    return null;
  }
  if (asset.width >= minSize.width && asset.height >= minSize.height) {
    return null;
  }
  return `This image is ${sizeText({ width: asset.width, height: asset.height })}. Use one of at least ${sizeText(minSize)}.`;
}

function failureMessage(error: unknown): string {
  if (error instanceof UploadFailedError || error instanceof StillProcessingError) {
    return error.message;
  }
  return isApiError(error) ? error.message : GENERIC_FAILURE;
}

export function ImageUpload({
  label,
  minSize,
  shapeHint,
  altTextRequired = false,
  value,
  onChange,
}: ImageUploadProps): JSX.Element {
  const id = useId();
  const rulesId = `${id}-rules`;
  const fileInput = useRef<HTMLInputElement>(null);
  const running = useRef<AbortController | null>(null);
  const [stage, setStage] = useState<Stage>({ name: 'idle', refusal: null });
  const [dragging, setDragging] = useState(false);
  const limits = useUploadLimits();
  const queryClient = useQueryClient();
  const busy = stage.name === 'uploading' || stage.name === 'processing';
  useUnsavedGuard(busy, UPLOAD_IN_PROGRESS_MESSAGE);

  const previewUrl = stage.name === 'idle' ? null : stage.previewUrl;
  useEffect(
    () => () => {
      if (previewUrl !== null) {
        URL.revokeObjectURL(previewUrl);
      }
    },
    [previewUrl],
  );
  // Leaving the screen stops the upload; the client then deletes its session.
  useEffect(
    () => () => {
      running.current?.abort();
    },
    [],
  );

  async function send(
    file: File,
    mimeType: MediaUploadMimeType,
    reusedPreview?: string,
  ): Promise<void> {
    const controller = new AbortController();
    running.current = controller;
    const preview = reusedPreview ?? URL.createObjectURL(file);
    setStage({ name: 'uploading', file, previewUrl: preview, percent: 0 });
    try {
      const mediaAssetId = await uploadImage({
        file,
        mimeType,
        signal: controller.signal,
        onProgress: ({ sentBytes, totalBytes }) => {
          const percent = totalBytes === 0 ? 0 : Math.floor((sentBytes / totalBytes) * 100);
          setStage((now) => (now.name === 'uploading' ? { ...now, percent } : now));
        },
      });
      setStage({ name: 'processing', file, previewUrl: preview });
      const asset = await waitUntilProcessed(mediaAssetId, controller.signal);
      const problem =
        asset.status === 'FAILED' || asset.url === null
          ? PROCESSING_FAILED
          : tooSmall(asset, minSize);
      if (problem !== null) {
        // Nothing uses the refused file yet, so it does not stay in the library.
        await deleteMediaAsset(asset.id).catch(() => undefined);
        setStage({ name: 'failed', file, previewUrl: preview, message: problem, canRetry: false });
        return;
      }
      queryClient.setQueryData(mediaKeys.detail(asset.id), asset);
      setStage({ name: 'idle', refusal: null });
      onChange({ mediaAssetId: asset.id, url: asset.url ?? '', altText: asset.altText });
    } catch (error) {
      if (controller.signal.aborted) {
        setStage({ name: 'idle', refusal: null });
        return;
      }
      setStage({
        name: 'failed',
        file,
        previewUrl: preview,
        message: failureMessage(error),
        canRetry: !(error instanceof StillProcessingError),
      });
    } finally {
      if (running.current === controller) {
        running.current = null;
      }
    }
  }

  function pick(files: FileList | null): void {
    const maxBytes = limits.data?.maxMediaBytes;
    if (files === null || files.length === 0 || maxBytes === undefined) {
      return;
    }
    if (files.length > 1) {
      setStage({ name: 'idle', refusal: 'Choose one image at a time.' });
      return;
    }
    const file = files[0];
    const mimeType = file === undefined ? null : imageTypeOf(file);
    const refusal = file === undefined ? null : refusalOf(file, maxBytes);
    if (file === undefined || mimeType === null || refusal !== null) {
      setStage({ name: 'idle', refusal });
      return;
    }
    void send(file, mimeType);
  }

  function onFileChosen(event: ChangeEvent<HTMLInputElement>): void {
    pick(event.target.files);
    // Lets the same file be chosen again after a refusal.
    event.target.value = '';
  }

  function onDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setDragging(false);
    if (!busy) {
      pick(event.dataTransfer.files);
    }
  }

  function retry(): void {
    if (stage.name !== 'failed') {
      return;
    }
    const mimeType = imageTypeOf(stage.file);
    if (mimeType !== null) {
      void send(stage.file, mimeType, stage.previewUrl);
    }
  }

  const chooseButton = (text: string): JSX.Element => (
    <Button
      type="button"
      size="sm"
      variant="soft"
      disabled={limits.data === undefined || busy}
      aria-describedby={rulesId}
      onClick={() => fileInput.current?.click()}
    >
      {text}
    </Button>
  );

  const refusal = stage.name === 'idle' ? stage.refusal : null;

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-2">
      <span id={`${id}-label`} className="text-body-sm font-semibold text-ink">
        {label}
      </span>
      <Rules id={rulesId} limits={limits} minSize={minSize} shapeHint={shapeHint} />
      <input
        ref={fileInput}
        type="file"
        hidden
        accept={IMAGE_FORMATS.map((format) => format.mimeType).join(',')}
        onChange={onFileChosen}
      />

      {stage.name === 'idle' && value === null ? (
        <div
          data-testid="image-drop-area"
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => {
            setDragging(false);
          }}
          onDrop={onDrop}
          className={cn(
            'flex flex-col items-center gap-3 rounded-md border-2 border-dashed border-line bg-surf px-4 py-6 text-center',
            dragging && 'border-acc bg-surf2',
          )}
        >
          <ImageUp aria-hidden className="size-6 text-mute" />
          <p className="text-body-sm text-mute">Drop an image here, or</p>
          {chooseButton('Choose image')}
        </div>
      ) : null}

      {stage.name !== 'idle' ? (
        <div className="flex items-start gap-4 rounded-md border border-line bg-surf p-3">
          {/* A blob: preview of the picked file; next/image cannot load it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={stage.previewUrl}
            alt=""
            className="size-24 shrink-0 rounded-sm bg-surf2 object-contain"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="truncate text-body-sm text-ink">{stage.file.name}</p>
            {stage.name === 'uploading' ? (
              <>
                <div
                  role="progressbar"
                  aria-label={`Uploading ${stage.file.name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={stage.percent}
                  className="h-2 overflow-hidden rounded-pill bg-surf2"
                >
                  <div
                    className="h-full bg-acc-fill transition-[width]"
                    style={{ width: `${String(stage.percent)}%` }}
                  />
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-meta text-mute tabular-nums">{stage.percent}%</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="soft"
                    onClick={() => running.current?.abort()}
                  >
                    Cancel
                  </Button>
                </div>
              </>
            ) : null}
            {stage.name === 'processing' ? (
              <p role="status" className="text-meta text-mute">
                Processing the image…
              </p>
            ) : null}
            {stage.name === 'failed' ? (
              <>
                <p role="alert" className="text-meta text-danger">
                  {stage.message}
                </p>
                <div className="flex flex-wrap gap-2">
                  {stage.canRetry ? (
                    <Button type="button" size="sm" variant="solid" onClick={retry}>
                      Try again
                    </Button>
                  ) : null}
                  {chooseButton('Choose another image')}
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      {stage.name === 'idle' && value !== null ? (
        <ChosenImage
          key={value.mediaAssetId}
          value={value}
          altTextRequired={altTextRequired}
          onChange={onChange}
          replaceButton={chooseButton('Replace')}
        />
      ) : null}

      {refusal !== null ? (
        <p role="alert" className="text-meta text-danger">
          {refusal}
        </p>
      ) : null}
    </div>
  );
}

/** The rules, shown before a file is picked. */
function Rules({
  id,
  limits,
  minSize,
  shapeHint,
}: {
  id: string;
  limits: ReturnType<typeof useUploadLimits>;
  minSize: ImageSize | undefined;
  shapeHint: string | undefined;
}): JSX.Element {
  if (limits.isError) {
    return (
      <div id={id} className="flex items-center gap-3">
        <p role="alert" className="text-meta text-danger">
          The upload limits could not be loaded.
        </p>
        <Button type="button" size="sm" variant="soft" onClick={() => void limits.refetch()}>
          Retry
        </Button>
      </div>
    );
  }
  if (limits.data === undefined) {
    return (
      <p id={id} className="text-meta text-mute">
        Loading the upload limits…
      </p>
    );
  }
  const size = minSize === undefined ? '' : ` At least ${sizeText(minSize)}.`;
  const shape = shapeHint === undefined ? '' : ` ${shapeHint}.`;
  return (
    <p id={id} className="text-meta text-mute">
      {FORMAT_NAMES}, up to {formatFileSize(limits.data.maxMediaBytes)}.{size}
      {shape}
    </p>
  );
}

/** The uploaded image from the media host, its alt text, and Replace and Remove. */
function ChosenImage({
  value,
  altTextRequired,
  onChange,
  replaceButton,
}: {
  value: ImageUploadValue;
  altTextRequired: boolean;
  onChange: (value: ImageUploadValue | null) => void;
  replaceButton: JSX.Element;
}): JSX.Element {
  const altId = useId();
  const asset = useMediaAsset(value.mediaAssetId);
  const save = useUpdateMediaAsset();
  const [draft, setDraft] = useState(value.altText);
  const [error, setError] = useState<string | null>(null);

  async function saveAltText(): Promise<void> {
    const altText = draft.trim();
    if (altTextRequired && altText === '') {
      setError(ALT_TEXT_REQUIRED_MESSAGE);
      return;
    }
    setError(null);
    const loaded = asset.data;
    if (loaded === undefined || altText === loaded.altText) {
      return;
    }
    try {
      const saved = await save.mutateAsync({
        mediaAssetId: value.mediaAssetId,
        body: { altText, updatedAt: loaded.updatedAt },
      });
      onChange({ ...value, altText: saved.altText });
    } catch (saveError) {
      setError(
        isApiError(saveError)
          ? saveError.message
          : 'The alt text could not be saved. Please try again.',
      );
      // Someone may have changed the asset: the next save uses its latest version.
      void asset.refetch();
    }
  }

  const altLabel = altTextRequired ? 'Alt text (required)' : 'Alt text';
  const hint = 'Saved when you leave the field.';
  return (
    <div className="flex items-start gap-4 rounded-md border border-line bg-surf p-3">
      {/* Already resized by the worker (kyp/backend/storage.md section 3); nothing to optimise again. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={value.url}
        alt={value.altText}
        className="size-24 shrink-0 rounded-sm bg-surf2 object-contain"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <Field htmlFor={altId} label={altLabel} hint={hint} error={error ?? undefined}>
          <Input
            id={altId}
            value={draft}
            maxLength={300}
            aria-required={altTextRequired ? true : undefined}
            aria-invalid={error === null ? undefined : true}
            aria-describedby={error === null ? hintId(altId) : errorId(altId)}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            onBlur={() => void saveAltText()}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          {replaceButton}
          <Button type="button" size="sm" variant="soft" onClick={() => onChange(null)}>
            Remove
          </Button>
        </div>
      </div>
    </div>
  );
}
