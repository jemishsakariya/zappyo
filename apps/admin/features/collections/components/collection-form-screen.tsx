'use client';

import type { AdminCollection } from '@zappyo/validation';
import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion, PageHeaderSkeleton } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { ViewOnSiteLink } from '@/components/layout/view-on-site-link';
import { usePanelConfig } from '@/components/providers/panel-config';
import { StatusBadge } from '@/components/status-badge';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { publicSite, routes } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import { useCollection, useDeleteCollection } from '../api/collections.queries';

import { CollectionForm } from './collection-form';
import { CollectionGamesPanel } from './collection-games-panel';

/** `/collections/new`. */
export function NewCollectionScreen(): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New collection"
        description="Create it first, then choose its games. It stays a draft until you publish it."
      />
      <CollectionForm mode="create" />
    </div>
  );
}

/** Delete, asked first; afterwards the list of collections. */
function DeleteCollectionButton({ collection }: { collection: AdminCollection }): JSX.Element {
  const router = useRouter();
  const remove = useDeleteCollection();
  return (
    <ConfirmDialog
      title={`Delete "${collection.title}"?`}
      description="The list and its page on the website go. The games stay. This cannot be undone."
      confirmLabel="Delete collection"
      tone="danger"
      trigger={
        <Button variant="danger">
          <Trash2 aria-hidden="true" />
          Delete
        </Button>
      }
      onConfirm={async () => {
        await remove.mutateAsync(collection.id);
        toast.success(`${collection.title} deleted. ${WEBSITE_UPDATE_NOTE}`);
        router.push(routes.collections());
      }}
    />
  );
}

/**
 * The form and the games list of one loaded collection. Both save with the `updatedAt` of the latest
 * version either of them saved, kept here.
 */
function CollectionEditor({ loaded }: { loaded: AdminCollection }): JSX.Element {
  const [collection, setCollection] = useState(loaded);
  const { webOrigin } = usePanelConfig();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={collection.title}
        description={`/collection/${collection.slug}`}
        status={<StatusBadge kind="content" status={collection.status} />}
        actions={
          <>
            {collection.status === 'PUBLISHED' ? (
              <ViewOnSiteLink href={publicSite.collection(webOrigin, collection.slug)} />
            ) : null}
            <DeleteCollectionButton collection={collection} />
          </>
        }
      />
      {/* No new key when a refetch brings someone else's save: the form keeps the version it loaded and
          the stale-update dialog handles the rest. */}
      <CollectionForm mode="edit" collection={collection} onSaved={setCollection} />
      <CollectionGamesPanel collection={collection} onSaved={setCollection} />
    </div>
  );
}

/** `/collections/[collectionId]`: the collection form, filled in, and its games. */
export function EditCollectionScreen({ collectionId }: { collectionId: string }): JSX.Element {
  const query = useCollection(collectionId);

  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the collection">
        <PageHeaderSkeleton />
        <FormSkeleton fields={5} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    // A malformed id in the address is refused as invalid: for the admin it is the same missing page.
    if (isApiError(query.error, 'NOT_FOUND') || isApiError(query.error, 'VALIDATION_ERROR')) {
      return (
        <PageHeader
          title="This collection does not exist"
          description="It may have been deleted. Go back to the collections."
        />
      );
    }
    return (
      <LoadErrorState
        subject="this collection"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <CollectionEditor loaded={query.data} />;
}
