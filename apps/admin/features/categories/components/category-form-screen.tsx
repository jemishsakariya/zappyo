'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion, PageHeaderSkeleton } from '@/components/feedback/skeletons';
import { PageHeader } from '@/components/layout/page-header';
import { ViewOnSiteLink } from '@/components/layout/view-on-site-link';
import { usePanelConfig } from '@/components/providers/panel-config';
import { StatusBadge } from '@/components/status-badge';
import { OwnerFaqsSection } from '@/features/faqs';
import { SeoFieldsCard } from '@/features/seo';
import { publicSite } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import { categoryKeys, useCategory } from '../api/categories.queries';
import { CategoryForm } from './category-form';

/** `/categories/new`. */
export function NewCategoryScreen(): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New category"
        description="It goes last among its parent's categories; drag it into place on the categories tree."
      />
      <CategoryForm mode="create" />
    </div>
  );
}

/** `/categories/[categoryId]`: the category form, filled in. */
export function EditCategoryScreen({ categoryId }: { categoryId: string }): JSX.Element {
  const query = useCategory(categoryId);
  const { webOrigin } = usePanelConfig();
  const queryClient = useQueryClient();

  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the category">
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
          title="This category does not exist"
          description="It may have been merged or deleted. Go back to the categories."
        />
      );
    }
    return (
      <LoadErrorState
        subject="this category"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={1}
      />
    );
  }

  const category = query.data;
  // A visible category under a hidden parent is hidden on the website too; its page then says so.
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={category.name}
        description={`/category/${category.slug}`}
        status={
          <StatusBadge kind="visibility" status={category.isVisible ? 'VISIBLE' : 'HIDDEN'} />
        }
        actions={
          category.isVisible ? (
            <ViewOnSiteLink href={publicSite.category(webOrigin, category.slug)} />
          ) : undefined
        }
      />
      {/* No new key when a refetch brings someone else's save: the form keeps the version it loaded and
          the stale-update dialog handles the rest. */}
      <CategoryForm mode="edit" category={category} />
      <SeoFieldsCard
        target="category"
        entityId={category.id}
        isOnWebsite={category.isVisible}
        onSaved={() => {
          // The tree shows the index switch.
          void queryClient.invalidateQueries({ queryKey: categoryKeys.tree() });
        }}
      />
      <OwnerFaqsSection
        owner={{ scope: 'CATEGORY', id: category.id, name: category.name }}
        hostPermission="categories.manage"
      />
    </div>
  );
}
