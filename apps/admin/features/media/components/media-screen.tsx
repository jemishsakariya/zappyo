'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ListMediaQuerySchema } from '@zappyo/validation';
import { useState, type JSX } from 'react';

import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import {
  MEDIA_KIND_FILTER,
  MEDIA_STATUS_FILTER,
  MediaBrowser,
} from '@/components/media/media-browser';
import { mediaName } from '@/components/media/media-grid';
import { mediaKeys } from '@/components/media/media.queries';
import { ImageUpload } from '@/components/upload';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { MediaDetailsPanel } from './media-details-panel';

const FILTERS = [MEDIA_KIND_FILTER, MEDIA_STATUS_FILTER];

/**
 * `/media` (kyp/adminpanel/screens.md): upload an image, then find, describe and tidy the library. A new
 * upload opens its details, so the alt text can be written at once.
 */
export function MediaScreen(): JSX.Element {
  const state = useUrlTableState(ListMediaQuerySchema);
  const queryClient = useQueryClient();
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Media"
        description="Images used by games and categories. Upload them here or from a form, describe them, and delete the ones nothing uses."
      />
      <section className="max-w-xl rounded-lg border border-line bg-surf p-4">
        <ImageUpload
          label="Upload an image"
          value={null}
          onChange={(uploaded) => {
            if (uploaded === null) {
              return;
            }
            toast.success('Image uploaded');
            void queryClient.invalidateQueries({ queryKey: mediaKeys.lists() });
            setOpenId(uploaded.mediaAssetId);
          }}
        />
      </section>
      <MediaBrowser
        label="Media files"
        state={state}
        params={state.params}
        filters={FILTERS}
        emptyHint="Upload an image above. Images added from a game or category form appear here too."
        onActivate={(asset) => {
          setOpenId(asset.id);
        }}
        actionLabel={(asset) => `Open ${mediaName(asset)}`}
      />
      <MediaDetailsPanel
        mediaAssetId={openId}
        onClose={() => {
          setOpenId(null);
        }}
      />
    </div>
  );
}
