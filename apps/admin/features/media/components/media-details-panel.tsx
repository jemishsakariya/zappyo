'use client';

import {
  UpdateMediaAssetBodySchema,
  type AdminMediaAssetDetail,
  type MediaUsage,
} from '@zappyo/validation';
import { ExternalLink } from 'lucide-react';
import type { JSX } from 'react';
import type { z } from 'zod';

import { Button, DialogContent, Dialog } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { AppForm, TextareaField, TextField, useAppForm } from '@/components/form';
import { mediaName } from '@/components/media/media-grid';
import {
  useDeleteMediaAsset,
  useMediaAsset,
  useUpdateMediaAsset,
} from '@/components/media/media.queries';
import { StatusBadge } from '@/components/status-badge';
import { formatFileSize } from '@/lib/format';
import { isApiError } from '@/services/api-error';

/*
 * The details of one file in the library (kyp/adminpanel/screens.md, /media): the image, its facts, the
 * title and alt text form, where it is used, and Delete, which is offered only while nothing uses it.
 * A side panel on the right, built on the dialog, so it traps focus and closes on Esc.
 */

type MediaValues = z.input<typeof UpdateMediaAssetBodySchema>;

const FIELD_LABELS = { title: 'Title', altText: 'Alt text' };

const USAGE_TYPES: Record<MediaUsage['type'], string> = {
  GAME: 'Game',
  CATEGORY: 'Category',
  COLLECTION: 'Collection',
  AD_CAMPAIGN: 'Ad campaign',
};

/** "Game “Rocket Run”, icon". */
export function usageText(usage: MediaUsage): string {
  return `${USAGE_TYPES[usage.type]} “${usage.title}”, ${usage.role.toLowerCase().replaceAll('_', ' ')}`;
}

function valuesOf(asset: AdminMediaAssetDetail): MediaValues {
  return { title: asset.title, altText: asset.altText, updatedAt: asset.updatedAt };
}

const UPLOADED_AT = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

function Facts({ asset }: { asset: AdminMediaAssetDetail }): JSX.Element {
  const facts: Array<[string, string]> = [
    ['File name', asset.originalFileName],
    ['Type', asset.mimeType],
    ['Size', formatFileSize(asset.sizeBytes)],
    [
      'Dimensions',
      asset.width === null || asset.height === null
        ? 'Not known yet'
        : `${String(asset.width)} × ${String(asset.height)} px`,
    ],
    ['Uploaded', UPLOADED_AT.format(new Date(asset.createdAt))],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-body-sm">
      {facts.map(([term, detail]) => (
        <div key={term} className="contents">
          <dt className="text-mute">{term}</dt>
          <dd className="min-w-0 break-words text-ink">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

function DetailsForm({ asset }: { asset: AdminMediaAssetDetail }): JSX.Element {
  const update = useUpdateMediaAsset();
  const latest = useMediaAsset(asset.id);
  const form = useAppForm(UpdateMediaAssetBodySchema, valuesOf(asset));
  return (
    <AppForm
      form={form}
      label="File details"
      savedMessage="File details saved"
      fieldLabels={FIELD_LABELS}
      className="max-w-none gap-4"
      onSave={async (values) =>
        valuesOf(await update.mutateAsync({ mediaAssetId: asset.id, body: values }))
      }
      onReloadLatest={async () => {
        const reloaded = await latest.refetch();
        if (reloaded.data !== undefined) {
          form.reset(valuesOf(reloaded.data));
        }
      }}
    >
      <TextField<MediaValues> name="title" label="Title" hint="Only admins see it." />
      <TextareaField<MediaValues>
        name="altText"
        label="Alt text"
        hint="What the image shows, for people who cannot see it. Leave empty for a decorative image."
      />
    </AppForm>
  );
}

function UsageAndDelete({
  asset,
  onDeleted,
  onRefetch,
}: {
  asset: AdminMediaAssetDetail;
  onDeleted: () => void;
  onRefetch: () => void;
}): JSX.Element {
  const remove = useDeleteMediaAsset();
  const used = asset.usage.length > 0;
  return (
    <section aria-labelledby="media-usage-heading" className="flex flex-col gap-3">
      <h3 id="media-usage-heading" className="text-title-small">
        Used in
      </h3>
      {used ? (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-body-sm text-ink">
          {asset.usage.map((usage) => (
            <li key={`${usage.type}-${usage.id}-${usage.role}`}>{usageText(usage)}</li>
          ))}
        </ul>
      ) : (
        <p className="text-body-sm text-mute">Nothing uses this file.</p>
      )}
      {used ? (
        <p className="text-body-sm text-mute">
          A file in use cannot be deleted. Remove it from the places above first.
        </p>
      ) : (
        <ConfirmDialog
          title="Delete this file?"
          description={`“${mediaName(asset)}” leaves the library and storage. This cannot be undone.`}
          confirmLabel="Delete file"
          tone="danger"
          trigger={
            <Button type="button" variant="danger" size="sm" className="self-start">
              Delete file
            </Button>
          }
          onConfirm={async () => {
            try {
              await remove.mutateAsync(asset.id);
            } catch (error) {
              // Something started using it since it was loaded: show where.
              if (isApiError(error, 'MEDIA_IN_USE')) {
                onRefetch();
              }
              throw error;
            }
            toast.success('File deleted');
            onDeleted();
          }}
        />
      )}
    </section>
  );
}

export function MediaDetailsPanel({
  mediaAssetId,
  onClose,
}: {
  mediaAssetId: string | null;
  onClose: () => void;
}): JSX.Element {
  const asset = useMediaAsset(mediaAssetId);

  let body: JSX.Element;
  if (asset.isPending) {
    body = (
      <LoadingRegion label="Loading the file">
        <FormSkeleton fields={3} />
      </LoadingRegion>
    );
  } else if (asset.isError) {
    body = (
      <LoadErrorState subject="the file" error={asset.error} onRetry={() => void asset.refetch()} />
    );
  } else {
    const loaded = asset.data;
    body = (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          {loaded.url === null ? null : (
            // The widest variant from the media host; next/image has nothing to optimise.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={loaded.url}
              alt={loaded.altText}
              className="max-h-72 w-full rounded-md bg-surf2 object-contain"
            />
          )}
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge kind="media" status={loaded.status} />
            {loaded.url === null ? null : (
              <a
                href={loaded.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-body-sm font-semibold text-acc underline underline-offset-2"
              >
                Open the file
                <ExternalLink aria-hidden="true" className="size-3.5" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
          </div>
          <Facts asset={loaded} />
        </div>
        <DetailsForm key={loaded.id} asset={loaded} />
        <UsageAndDelete asset={loaded} onDeleted={onClose} onRefetch={() => void asset.refetch()} />
      </div>
    );
  }

  return (
    <Dialog
      open={mediaAssetId !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent
        title={asset.data === undefined ? 'File details' : mediaName(asset.data)}
        className="top-0 right-0 left-auto h-dvh max-h-dvh w-full max-w-md translate-x-0 translate-y-0 rounded-none"
      >
        {body}
      </DialogContent>
    </Dialog>
  );
}
