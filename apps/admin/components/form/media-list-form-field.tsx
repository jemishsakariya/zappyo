'use client';

import {
  MediaAssetSummarySchema,
  type MediaAssetSummary,
  type MediaKind,
} from '@zappyo/validation';
import { ArrowDown, ArrowUp, ImageOff, X } from 'lucide-react';
import { useId, useRef, useState, type JSX } from 'react';
import { useController, useFormContext, type FieldValues } from 'react-hook-form';
import { z } from 'zod';

import { Button, IconButton } from '@zappyo/ui';

import { pixelsText, smallImageWarning, type MinImageSize } from '@/components/pickers/image-size';
import { MediaPickerDialog } from '@/components/pickers/media-picker';
import { SortableList } from '@/components/sortable';

import type { BaseFieldProps } from './use-field';

type MediaListFormFieldProps<Values extends FieldValues> = Omit<
  BaseFieldProps<Values>,
  'required'
> & {
  /** One item's name, such as "Screenshot": rows are "Screenshot 1", "Screenshot 2"… */
  itemLabel: string;
  /** The most files the list takes; Add hides once it is full. */
  max: number;
  kind?: MediaKind | undefined;
  minSize?: MinImageSize | undefined;
};

/** A form value that is a list of chosen files. Anything else shows as an empty list. */
const ChosenMediaListSchema = z.array(MediaAssetSummarySchema).catch([]);

/** The list after the admin picked a file: added at the end, unless it is in the list already. */
export function withFile(
  files: readonly MediaAssetSummary[],
  file: MediaAssetSummary,
): MediaAssetSummary[] | null {
  return files.some((item) => item.id === file.id) ? null : [...files, file];
}

/** One file of the list: its picture, its name, its size, and a warning when it is too small. */
function FileSummary({
  file,
  name,
  minSize,
}: {
  file: MediaAssetSummary;
  name: string;
  minSize: MinImageSize | undefined;
}): JSX.Element {
  const warning = minSize === undefined ? undefined : smallImageWarning(file, minSize);
  return (
    <div className="flex min-h-11 flex-1 items-center gap-3">
      <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line bg-surf2">
        {file.url === null ? (
          <ImageOff aria-hidden="true" className="size-5 text-mute" />
        ) : (
          // A resized variant from the media host; next/image has nothing to optimise.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={file.url} alt={file.altText} className="size-full object-contain" />
        )}
      </span>
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="font-semibold">{name}</span>
        {file.width === null || file.height === null ? null : (
          <span className="text-meta text-mute">{pixelsText(file.width, file.height)}</span>
        )}
        {warning === undefined ? null : <span className="text-meta text-warning">{warning}</span>}
      </span>
    </div>
  );
}

/**
 * An ordered list of files inside an `AppForm`, such as a game's screenshots: add from the media library,
 * remove, and reorder by drag, keyboard or the Move buttons. Each change marks the form changed; Save
 * sends the list in its order.
 */
export function MediaListFormField<Values extends FieldValues>({
  name,
  label,
  hint,
  readOnly = false,
  itemLabel,
  max,
  kind,
  minSize,
}: MediaListFormFieldProps<Values>): JSX.Element {
  const id = useId();
  const { control } = useFormContext<Values>();
  const { field, fieldState } = useController({ control, name });
  const files = ChosenMediaListSchema.parse(field.value);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const addButton = useRef<HTMLElement | null>(null);
  // After a remove, focus goes to Add, which may only now appear (the list was full).
  const focusAddWhenShown = useRef(false);
  const error = fieldState.error?.message;
  const isFull = files.length >= max;
  const positionOf = new Map(files.map((file, index) => [file.id, index + 1]));
  const nameOf = (file: MediaAssetSummary): string =>
    `${itemLabel} ${String(positionOf.get(file.id) ?? '')}`.trim();

  function change(next: MediaAssetSummary[]): void {
    field.onChange(next);
    field.onBlur();
  }

  const describedBy = [
    hint === undefined ? null : `${id}-hint`,
    error === undefined ? null : `${id}-error`,
  ]
    .filter((part) => part !== null)
    .join(' ');

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={describedBy === '' ? undefined : describedBy}
      className="flex flex-col gap-2"
    >
      <span id={`${id}-label`} className="text-body-sm font-semibold text-ink">
        {label}
      </span>
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className="text-meta text-mute">
          {hint}
        </p>
      )}
      {files.length === 0 ? (
        <p className="text-body-sm text-mute">No {label.toLowerCase()} yet.</p>
      ) : null}
      {files.length > 0 && readOnly ? (
        // Read only: the list as it is, with no grips or buttons.
        <ol aria-label={label} className="flex flex-col gap-2">
          {files.map((file) => (
            <li
              key={file.id}
              className="flex items-center rounded-md border border-line bg-surf px-2 py-1.5"
            >
              <FileSummary file={file} name={nameOf(file)} minSize={minSize} />
            </li>
          ))}
        </ol>
      ) : null}
      {files.length > 0 && !readOnly ? (
        <SortableList<MediaAssetSummary>
          label={label}
          items={files}
          getId={(file) => file.id}
          getLabel={nameOf}
          onReorder={(orderedIds) => {
            const byId = new Map(files.map((file) => [file.id, file]));
            change(orderedIds.flatMap((fileId) => byId.get(fileId) ?? []));
            return Promise.resolve();
          }}
          renderItem={(file, controls) => {
            const fileName = nameOf(file);
            return (
              <div className="flex flex-1 items-center gap-3">
                <FileSummary file={file} name={fileName} minSize={minSize} />
                <IconButton
                  aria-label={`Move ${fileName} up`}
                  disabled={controls.moveUp === null}
                  onClick={() => controls.moveUp?.()}
                >
                  <ArrowUp />
                </IconButton>
                <IconButton
                  aria-label={`Move ${fileName} down`}
                  disabled={controls.moveDown === null}
                  onClick={() => controls.moveDown?.()}
                >
                  <ArrowDown />
                </IconButton>
                <IconButton
                  aria-label={`Remove ${fileName}`}
                  onClick={() => {
                    setNotice(null);
                    focusAddWhenShown.current = true;
                    change(files.filter((item) => item.id !== file.id));
                  }}
                >
                  <X />
                </IconButton>
              </div>
            );
          }}
        />
      ) : null}
      <p className="text-meta text-mute">
        {files.length} of {max}
      </p>
      {readOnly || isFull ? null : (
        <div
          ref={(node) => {
            // A new callback each render, so React calls it after every change of the list.
            if (node !== null && focusAddWhenShown.current) {
              focusAddWhenShown.current = false;
              node.querySelector('button')?.focus();
            }
          }}
        >
          <Button
            type="button"
            size="sm"
            variant="soft"
            onClick={(event) => {
              addButton.current = event.currentTarget;
              setNotice(null);
              setOpen(true);
            }}
          >
            Add {itemLabel.toLowerCase()}
          </Button>
        </div>
      )}
      {notice === null ? null : (
        <p role="status" className="text-meta text-warning">
          {notice}
        </p>
      )}
      {error === undefined ? null : (
        <p id={`${id}-error`} className="text-meta text-danger">
          {error}
        </p>
      )}
      <MediaPickerDialog
        open={open}
        onOpenChange={setOpen}
        title={`Add ${itemLabel.toLowerCase()}`}
        kind={kind}
        returnFocusTo={addButton}
        onPick={(file) => {
          const next = withFile(files, file);
          if (next === null) {
            setNotice(`That image is already one of the ${label.toLowerCase()}.`);
            return;
          }
          change(next);
        }}
      />
    </div>
  );
}
