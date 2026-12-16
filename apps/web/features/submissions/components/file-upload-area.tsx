'use client';

import { FileArchive, ImagePlus } from 'lucide-react';
import { useId, useState, type ChangeEvent, type DragEvent, type JSX } from 'react';

import type { SubmissionFileRole } from '@zappyo/validation';
import { buttonVariants, cn } from '@zappyo/ui';

import type { SubmissionUploads } from '../hooks/use-submission-uploads';
import {
  acceptFor,
  fileRefusal,
  rulesText,
  screenshotCountRefusal,
  type FileLimits,
} from '../lib/file-checks';
import { UploadRow } from './upload-row';

export type FileUploadAreaProps = {
  fileRole: SubmissionFileRole;
  /** The area's heading, such as "Game ZIP file". */
  title: string;
  /** The button that opens the file chooser; also the file input's name. */
  chooseLabel: string;
  isRequired: boolean;
  limits: FileLimits;
  uploads: SubmissionUploads;
  /** The heading level of the area's title, one below the section it sits in. */
  headingLevel: 'h3' | 'h4';
};

/**
 * One kind of file of a submission (P6-FE-03): the rules first, a button (or a drop) to choose the file,
 * a quick check of its type and size against the settings before anything is sent, then a row per file
 * with its progress. Screenshots take several files, up to the limit; a game ZIP or an icon takes one.
 */
export function FileUploadArea({
  fileRole: role,
  title,
  chooseLabel,
  isRequired,
  limits,
  uploads,
  headingLevel,
}: FileUploadAreaProps): JSX.Element {
  const Heading = headingLevel;
  const id = useId();
  const titleId = `${id}-title`;
  const rulesId = `${id}-rules`;
  const inputId = `${id}-input`;
  const [refusal, setRefusal] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const isMany = role === 'SCREENSHOT';
  const entries = uploads.entries.filter((entry) => entry.role === role);
  const Icon = role === 'GAME_ZIP' ? FileArchive : ImagePlus;

  function choose(files: readonly File[]): void {
    setRefusal(null);
    if (files.length === 0) {
      return;
    }
    if (!isMany && files.length > 1) {
      setRefusal('Choose one file.');
      return;
    }
    if (isMany) {
      const kept = entries.filter((entry) => entry.stage !== 'failed').length;
      const tooMany = screenshotCountRefusal(kept, files.length, limits);
      if (tooMany !== null) {
        setRefusal(tooMany);
        return;
      }
    }
    for (const file of files) {
      const problem = fileRefusal(file, role, limits);
      if (problem !== null) {
        setRefusal(problem);
        return;
      }
    }
    for (const file of files) {
      uploads.add(role, file);
    }
  }

  function onChosen(event: ChangeEvent<HTMLInputElement>): void {
    choose(Array.from(event.target.files ?? []));
    // Lets the same file be chosen again after a refusal or a removal.
    event.target.value = '';
  }

  function onDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setIsDragging(false);
    choose(Array.from(event.dataTransfer.files));
  }

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Heading id={titleId} className="text-title-small">
          {isRequired ? title : `${title} (optional)`}
        </Heading>
        <p id={rulesId} className="text-meta text-mute">
          {rulesText(role, limits)}
        </p>
      </div>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => {
          setIsDragging(false);
        }}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-center gap-3 rounded-md border-2 border-dashed border-line px-4 py-5 text-center',
          isDragging && 'border-acc bg-surf2',
        )}
      >
        <Icon aria-hidden className="size-6 text-mute" />
        <input
          id={inputId}
          type="file"
          accept={acceptFor(role, limits)}
          multiple={isMany}
          aria-describedby={rulesId}
          onChange={onChosen}
          className="peer sr-only"
        />
        <label
          htmlFor={inputId}
          className={cn(
            buttonVariants({ variant: 'soft', size: 'md' }),
            'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-acc',
          )}
        >
          {chooseLabel}
        </label>
        <p className="text-meta text-mute">{isMany ? 'or drop images here' : 'or drop it here'}</p>
      </div>
      {refusal === null ? null : (
        <p role="alert" className="text-body-sm text-danger">
          {refusal}
        </p>
      )}
      {entries.length === 0 ? null : (
        <ul aria-label={`${title} uploads`} className="flex flex-col gap-2">
          {entries.map((entry) => (
            <UploadRow
              key={entry.key}
              entry={entry}
              onPause={() => {
                uploads.pause(entry.key);
              }}
              onResume={() => {
                uploads.resume(entry.key);
              }}
              onCancel={() => {
                uploads.cancel(entry.key);
              }}
              onRetry={() => {
                uploads.retry(entry.key);
              }}
              onRemove={() => {
                void uploads.remove(entry.key);
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
