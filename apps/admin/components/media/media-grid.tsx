'use client';

import { ImageOff } from 'lucide-react';
import type { JSX } from 'react';

import { cn } from '@zappyo/ui';
import type { AdminMediaAsset } from '@zappyo/validation';

import { StatusBadge, statusLook } from '@/components/status-badge';
import { formatFileSize } from '@/lib/format';

/*
 * The grid of media files (kyp/adminpanel/screens.md, /media): a thumbnail, the name, the size and, while
 * it is not ready, the status. The library opens a file's details from it; the media picker chooses one.
 * Each card has one button, which covers the whole card, so the grid is a plain list of buttons for the
 * keyboard and screen readers.
 */

/** The narrowest WebP variant, for a small card; the full URL when there is none. */
export function thumbnailUrl(asset: AdminMediaAsset): string | null {
  const webp = asset.variants
    .filter((variant) => variant.format === 'webp')
    .sort((first, second) => first.width - second.width);
  return webp[0]?.url ?? asset.url;
}

/** What the card calls the file: its title, else the name it was uploaded with. */
export function mediaName(asset: AdminMediaAsset): string {
  return asset.title.trim() === '' ? asset.originalFileName : asset.title;
}

function detailsLine(asset: AdminMediaAsset): string {
  const size = formatFileSize(asset.sizeBytes);
  return asset.width === null || asset.height === null
    ? size
    : `${String(asset.width)} × ${String(asset.height)} · ${size}`;
}

/** The card's name: the action, then the status while the file is not ready ("…, processing"). */
function accessibleName(asset: AdminMediaAsset, action: string): string {
  return asset.status === 'READY'
    ? action
    : `${action}, ${statusLook('media', asset.status).label.toLowerCase()}`;
}

export type MediaGridProps = {
  /** The name of the list for screen readers, such as "Media files". */
  label: string;
  items: readonly AdminMediaAsset[];
  /** The library opens the file; the picker selects it. */
  onActivate: (asset: AdminMediaAsset) => void;
  /** The button's name for screen readers, such as "Open rocket.png". */
  actionLabel: (asset: AdminMediaAsset) => string;
  /** In the picker: the chosen file. Cards then say whether they are chosen (`aria-pressed`). */
  selectedId?: string | null | undefined;
  /** In the picker: files that cannot be chosen, such as one still processing. */
  isDisabled?: ((asset: AdminMediaAsset) => boolean) | undefined;
};

export function MediaGrid({
  label,
  items,
  onActivate,
  actionLabel,
  selectedId,
  isDisabled,
}: MediaGridProps): JSX.Element {
  const selectable = selectedId !== undefined;
  return (
    <ul aria-label={label} className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
      {items.map((asset) => {
        // A file still processing, or failed, has no URL yet, so it shows the empty picture.
        const thumbnail = thumbnailUrl(asset);
        const selected = selectable && asset.id === selectedId;
        return (
          <li
            key={asset.id}
            className={cn(
              'relative flex flex-col gap-2 rounded-md border-2 border-line bg-surf p-2 has-[button:hover]:border-ink has-[button:disabled]:opacity-50',
              selected && 'border-acc has-[button:hover]:border-acc',
            )}
          >
            <span className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-sm bg-surf2">
              {thumbnail === null ? (
                <ImageOff aria-hidden="true" className="size-6 text-mute" />
              ) : (
                // A resized variant from the media host; next/image has nothing to optimise.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbnail} alt="" loading="lazy" className="size-full object-contain" />
              )}
            </span>
            {/*
             * Only the name is in the button, so its visible text stays part of its name (WCAG 2.5.3);
             * its ::after covers the whole card, so the card is still one click target.
             */}
            <button
              type="button"
              aria-label={accessibleName(asset, actionLabel(asset))}
              aria-pressed={selectable ? selected : undefined}
              disabled={isDisabled?.(asset) === true}
              onClick={() => {
                onActivate(asset);
              }}
              className="cursor-pointer truncate text-left text-body-sm font-semibold text-ink outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-acc disabled:cursor-not-allowed"
            >
              {mediaName(asset)}
            </button>
            <span className="text-meta text-mute tabular-nums">{detailsLine(asset)}</span>
            {asset.status === 'READY' ? null : <StatusBadge kind="media" status={asset.status} />}
          </li>
        );
      })}
    </ul>
  );
}
