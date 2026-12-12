'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  ListMediaQuerySchema,
  type AdminMediaAsset,
  type AdminMediaAssetDetail,
  type MediaAssetSummary,
  type MediaKind,
} from '@zappyo/validation';
import { ImageOff } from 'lucide-react';
import { useId, useRef, useState, type JSX, type RefObject } from 'react';

import { Button, Dialog, DialogClose, DialogContent } from '@zappyo/ui';

import { MEDIA_KIND_FILTER, MediaBrowser } from '@/components/media/media-browser';
import { mediaName } from '@/components/media/media-grid';
import { mediaKeys } from '@/components/media/media.queries';
import { ImageUpload } from '@/components/upload';
import { useCan } from '@/hooks/use-can';
import { useLocalTableState } from '@/hooks/use-local-table-state';

import { smallImageWarning, type MinImageSize } from './image-size';

/*
 * The media picker (kyp/adminpanel/screens.md, the game Media tab and the category form): a field that
 * shows the chosen image, and a dialog to choose another from the library. Reading the library needs no
 * permission of its own (kyp/adminpanel/roles-and-permissions.md section 3), so the picker works with the
 * host form's permission; uploading a new image from it needs `media.manage`.
 */

/** The fields a form keeps of a chosen file: what the API answers for media on games. */
export function summaryOf(asset: AdminMediaAsset | AdminMediaAssetDetail): MediaAssetSummary {
  return {
    id: asset.id,
    kind: asset.kind,
    status: asset.status,
    url: asset.url,
    width: asset.width,
    height: asset.height,
    altText: asset.altText,
  };
}

export type MediaPickerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The dialog's title, such as "Choose the icon". */
  title: string;
  /** Only this type of file; any type when left out. */
  kind?: MediaKind | undefined;
  /** The file chosen with "Use this file". */
  onPick: (asset: MediaAssetSummary) => void;
  /** Where focus goes on close: the button that opened the picker. */
  returnFocusTo?: RefObject<HTMLElement | null> | undefined;
};

/** The library in a dialog, ready files only; its search and filters stay inside the dialog. */
function PickerBody({
  kind,
  onPick,
}: Pick<MediaPickerDialogProps, 'kind' | 'onPick'>): JSX.Element {
  const state = useLocalTableState(ListMediaQuerySchema);
  const queryClient = useQueryClient();
  const mayUpload = useCan('media.manage');
  const [chosen, setChosen] = useState<MediaAssetSummary | null>(null);
  const params = {
    ...state.params,
    status: 'READY' as const,
    ...(kind === undefined ? {} : { kind }),
  };

  return (
    <div className="flex flex-col gap-5">
      {mayUpload ? (
        <ImageUpload
          label="Upload a new image"
          value={null}
          onChange={(uploaded) => {
            if (uploaded === null) {
              return;
            }
            void queryClient.invalidateQueries({ queryKey: mediaKeys.lists() });
            // The widget put the processed asset in the cache.
            const asset = queryClient.getQueryData<AdminMediaAssetDetail>(
              mediaKeys.detail(uploaded.mediaAssetId),
            );
            if (asset !== undefined) {
              setChosen(summaryOf(asset));
            }
          }}
        />
      ) : null}
      <MediaBrowser
        label="Media files"
        state={state}
        params={params}
        filters={kind === undefined ? [MEDIA_KIND_FILTER] : []}
        emptyHint={
          mayUpload
            ? 'Upload an image above to use it here.'
            : 'Ask an admin who manages media to upload images.'
        }
        selectedId={chosen?.id ?? null}
        onActivate={(asset) => {
          setChosen(summaryOf(asset));
        }}
        actionLabel={(asset) => `Choose ${mediaName(asset)}`}
      />
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-line bg-surf pt-4">
        <DialogClose asChild>
          <Button type="button" variant="soft">
            Cancel
          </Button>
        </DialogClose>
        <Button
          type="button"
          variant="accent"
          disabled={chosen === null}
          onClick={() => {
            if (chosen !== null) {
              onPick(chosen);
            }
          }}
        >
          Use this file
        </Button>
      </div>
    </div>
  );
}

export function MediaPickerDialog({
  open,
  onOpenChange,
  title,
  kind,
  onPick,
  returnFocusTo,
}: MediaPickerDialogProps): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={title}
        className="max-w-4xl"
        onCloseAutoFocus={(event) => {
          // The opening button may have been re-rendered as "Change"; focus it by reference.
          if (returnFocusTo?.current) {
            event.preventDefault();
            returnFocusTo.current.focus();
          }
        }}
      >
        {/* Radix mounts this only while open: each opening starts with a fresh search, no choice. */}
        <PickerBody
          kind={kind}
          onPick={(asset) => {
            onPick(asset);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

export type MediaFieldProps = {
  label: string;
  /** Under the label: the size or shape wanted. */
  hint?: string | undefined;
  value: MediaAssetSummary | null;
  onChange: (asset: MediaAssetSummary | null) => void;
  kind?: MediaKind | undefined;
  /** Shows the image without Choose or Remove (no edit permission). */
  readOnly?: boolean | undefined;
  /** A message from the form, such as "Choose an icon." */
  error?: string | undefined;
  /** The advised size: a smaller chosen image gets a warning (it can still be saved). */
  minSize?: MinImageSize | undefined;
};

/** One image of a form: the chosen file with Change and Remove, or Choose when there is none. */
export function MediaField({
  label,
  hint,
  value,
  onChange,
  kind,
  readOnly = false,
  error,
  minSize,
}: MediaFieldProps): JSX.Element {
  const id = useId();
  const [open, setOpen] = useState(false);
  const chooseButton = useRef<HTMLElement | null>(null);
  const warning = minSize === undefined ? undefined : smallImageWarning(value, minSize);
  const describedBy = [
    hint === undefined ? null : `${id}-hint`,
    warning === undefined ? null : `${id}-warning`,
    error === undefined ? null : `${id}-error`,
  ]
    .filter((part) => part !== null)
    .join(' ');

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={describedBy === '' ? undefined : describedBy}
      className="flex flex-col gap-1.5"
    >
      <span id={`${id}-label`} className="text-body-sm font-semibold text-ink">
        {label}
      </span>
      <div className="flex items-center gap-4">
        <span className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-surf2">
          {value?.url === null || value === null ? (
            <ImageOff aria-hidden="true" className="size-6 text-mute" />
          ) : (
            // A resized variant from the media host; next/image has nothing to optimise.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value.url} alt={value.altText} className="size-full object-contain" />
          )}
        </span>
        <div className="flex flex-col gap-2">
          {value === null ? <p className="text-body-sm text-mute">No image chosen.</p> : null}
          {readOnly ? null : (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="soft"
                aria-label={value === null ? `Choose ${label}` : `Change ${label}`}
                onClick={(event) => {
                  chooseButton.current = event.currentTarget;
                  setOpen(true);
                }}
              >
                {value === null ? 'Choose' : 'Change'}
              </Button>
              {value === null ? null : (
                <Button
                  type="button"
                  size="sm"
                  variant="soft"
                  aria-label={`Remove ${label}`}
                  onClick={() => {
                    onChange(null);
                  }}
                >
                  Remove
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className="text-meta text-mute">
          {hint}
        </p>
      )}
      {warning === undefined ? null : (
        <p id={`${id}-warning`} className="text-meta text-warning">
          {warning}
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
        title={`Choose ${label.toLowerCase()}`}
        kind={kind}
        onPick={onChange}
        returnFocusTo={chooseButton}
      />
    </div>
  );
}
