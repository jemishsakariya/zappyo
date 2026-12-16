'use client';

import type { JSX } from 'react';

import { Button, cn } from '@zappyo/ui';

import type { UploadEntry } from '../hooks/use-submission-uploads';
import { formatFileSize } from '../lib/file-checks';

export type UploadRowActions = {
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onRetry: () => void;
  onRemove: () => void;
};

export type UploadRowProps = UploadRowActions & { entry: UploadEntry };

/** How far the file is, in whole percent. */
function percentOf(entry: UploadEntry): number {
  if (entry.stage === 'done') {
    return 100;
  }
  return entry.sizeBytes === 0 ? 0 : Math.floor((entry.sentBytes / entry.sizeBytes) * 100);
}

/** The line under the file's name: where it is, in words. */
function stageText(entry: UploadEntry, percent: number): string {
  switch (entry.stage) {
    case 'sending':
      return `Uploading… ${String(percent)}%`;
    case 'paused':
      return `Paused at ${String(percent)}%.`;
    case 'reconnecting':
      return 'The connection dropped. The upload carries on by itself when it is back.';
    case 'failed':
      return entry.message ?? 'The upload stopped.';
    case 'done':
      return 'Uploaded.';
  }
}

/**
 * One file in an upload area (P6-FE-03): its name and size, a progress bar while it is on its way, where
 * it is in words, and the buttons that stage allows. Each button names the file for screen readers.
 */
export function UploadRow({
  entry,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onRemove,
}: UploadRowProps): JSX.Element {
  const percent = percentOf(entry);
  const name = entry.fileName;
  const inFlight =
    entry.stage === 'sending' || entry.stage === 'paused' || entry.stage === 'reconnecting';
  const isProblem = entry.stage === 'failed' || (entry.stage === 'done' && entry.message !== null);

  return (
    <li
      className="flex flex-col gap-2 rounded-md border border-line bg-surf px-4 py-3"
      data-upload-stage={entry.stage}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="min-w-0 text-body-sm font-semibold break-all text-ink">{name}</span>
        <span className="text-meta text-mute">{formatFileSize(entry.sizeBytes)}</span>
      </div>
      {inFlight ? (
        <div
          role="progressbar"
          aria-label={`Upload of ${name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-2 w-full overflow-hidden rounded-pill bg-line"
        >
          <div className="h-full rounded-pill bg-acc" style={{ width: `${String(percent)}%` }} />
        </div>
      ) : null}
      <p
        role={isProblem ? 'alert' : 'status'}
        className={cn('text-meta', isProblem ? 'text-danger' : 'text-mute')}
      >
        {entry.stage === 'done' && entry.message !== null
          ? entry.message
          : stageText(entry, percent)}
      </p>
      <div className="flex flex-wrap gap-2">
        {entry.stage === 'sending' ? (
          <Button
            type="button"
            size="sm"
            aria-label={`Pause the upload of ${name}`}
            onClick={onPause}
          >
            Pause
          </Button>
        ) : null}
        {entry.stage === 'paused' || entry.stage === 'reconnecting' ? (
          <Button
            type="button"
            size="sm"
            aria-label={`Resume the upload of ${name}`}
            onClick={onResume}
          >
            Resume
          </Button>
        ) : null}
        {inFlight ? (
          <Button
            type="button"
            size="sm"
            aria-label={`Cancel the upload of ${name}`}
            onClick={onCancel}
          >
            Cancel
          </Button>
        ) : null}
        {entry.stage === 'failed' ? (
          <Button
            type="button"
            size="sm"
            aria-label={`Try again to upload ${name}`}
            onClick={onRetry}
          >
            Try again
          </Button>
        ) : null}
        {entry.stage === 'failed' || entry.stage === 'done' ? (
          <Button type="button" size="sm" aria-label={`Remove ${name}`} onClick={onRemove}>
            Remove
          </Button>
        ) : null}
      </div>
    </li>
  );
}
