'use client';

import { CATEGORY_MAX_DEPTH, type AdminCategory } from '@zappyo/validation';
import { FolderPlus, FolderTree } from 'lucide-react';
import { useRef, useState, type JSX } from 'react';

import Link from 'next/link';

import { Button, EmptyState, Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { SortableTree } from '@/components/sortable';
import { routes } from '@/lib/routes';

import { useCategoryTree, useMoveCategory, useUpdateCategory } from '../api/categories.queries';

import { CategoryRow } from './category-row';

/** Where the order and the featured flag show on the website (P3-AD-07). */
const CATEGORY_PLACES_NOTE =
  'On the website, the sidebar lists the visible top-level categories in this order. Featured categories, in this order, fill the homepage’s Popular categories section and the category chips under Trending.';
import { DeleteCategoryDialog, type CategoryDialogProps } from './delete-category-dialog';
import { MergeCategoryDialog } from './merge-category-dialog';

const NO_CATEGORIES: readonly AdminCategory[] = [];

/** The open merge or delete dialog: which category, and the menu button that opened it. */
type Removal = {
  kind: 'merge' | 'delete';
  categoryId: string;
  opener: HTMLElement | null;
};

/** The merge or the delete dialog. */
function RemovalDialog({
  kind,
  ...props
}: CategoryDialogProps & { kind: Removal['kind'] }): JSX.Element {
  return kind === 'merge' ? (
    <MergeCategoryDialog {...props} />
  ) : (
    <DeleteCategoryDialog {...props} />
  );
}

/** The link to the empty form, in the page header and in the empty state. */
function NewCategoryLink({ size }: { size?: 'lg' }): JSX.Element {
  return (
    <Button asChild variant="accent" size={size}>
      <Link href={routes.newCategory()}>
        <FolderPlus aria-hidden="true" />
        New category
      </Link>
    </Button>
  );
}

/** The tree while it loads: a few rows, some indented. */
function CategoryTreeSkeleton(): JSX.Element {
  return (
    <LoadingRegion label="Loading the categories">
      <div aria-hidden="true" className="flex flex-col gap-2">
        {[false, true, true, false, true, false].map((nested, index) => (
          <Skeleton key={index} className={nested ? 'ms-6 h-14' : 'h-14'} />
        ))}
      </div>
    </LoadingRegion>
  );
}

/**
 * `/categories` (kyp/adminpanel/screens.md): the category tree, with New category and Edit. Drag a row, or use its menu, to reorder
 * and nest categories (up to `CATEGORY_MAX_DEPTH` levels); each move saves at once. The menu also shows or
 * hides a category, features it, merges it into another and deletes it.
 */
export function CategoriesScreen(): JSX.Element {
  const tree = useCategoryTree();
  const categories = tree.data ?? NO_CATEGORIES;
  const saveMove = useMoveCategory(categories);
  const update = useUpdateCategory();
  const [removal, setRemoval] = useState<Removal | null>(null);
  // Focus goes to the heading after a delete or merge, as the row it came from is gone.
  const heading = useRef<HTMLHeadingElement>(null);
  // Read from the tree as it is now: a refusal reloads it, with the counts someone else changed.
  const removing =
    removal === null ? undefined : categories.find((item) => item.id === removal.categoryId);

  function toggle(category: AdminCategory, change: 'isVisible' | 'isFeatured'): void {
    const value = !category[change];
    update.mutate(
      {
        categoryId: category.id,
        body:
          change === 'isVisible'
            ? { isVisible: value, updatedAt: category.updatedAt }
            : { isFeatured: value, updatedAt: category.updatedAt },
      },
      {
        onSuccess: () => {
          const done =
            change === 'isVisible'
              ? `${category.name} is ${value ? 'shown on' : 'hidden from'} the website`
              : `${category.name} is ${value ? 'featured' : 'no longer featured'}`;
          toast.success(done);
        },
        onError: (error) => {
          toast.error(error, `${category.name} could not be changed. Please try again.`);
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Categories"
        headingRef={heading}
        description="Drag a category, or use its menu, to change the order and to nest it under another (up to three levels). Each move saves at once."
        actions={<NewCategoryLink />}
      />
      <p className="text-body-sm text-mute">{CATEGORY_PLACES_NOTE}</p>
      {tree.isPending ? <CategoryTreeSkeleton /> : null}
      {tree.isError ? (
        <LoadErrorState
          subject="the categories"
          error={tree.error}
          onRetry={() => void tree.refetch()}
        />
      ) : null}
      {tree.isSuccess && categories.length === 0 ? (
        <EmptyState
          icon={<FolderTree />}
          title="No categories yet"
          description="Categories group the games on the website. Add the first one."
          action={<NewCategoryLink size="lg" />}
        />
      ) : null}
      {tree.isSuccess && categories.length > 0 ? (
        <SortableTree
          label="Categories"
          items={categories}
          maxLevels={CATEGORY_MAX_DEPTH}
          getLabel={(category) => category.name}
          onMove={saveMove}
          disabled={update.isPending}
          renderItem={(category, controls) => (
            <CategoryRow
              category={category}
              controls={controls}
              onToggleVisible={(item) => {
                toggle(item, 'isVisible');
              }}
              onToggleFeatured={(item) => {
                toggle(item, 'isFeatured');
              }}
              onMerge={(item, opener) => {
                setRemoval({ kind: 'merge', categoryId: item.id, opener });
              }}
              onDelete={(item, opener) => {
                setRemoval({ kind: 'delete', categoryId: item.id, opener });
              }}
            />
          )}
        />
      ) : null}
      {removal !== null && removing !== undefined ? (
        <RemovalDialog
          kind={removal.kind}
          category={removing}
          tree={categories}
          returnFocusTo={{ current: removal.opener }}
          fallbackFocusTo={heading}
          onClose={() => {
            setRemoval(null);
          }}
        />
      ) : null}
    </div>
  );
}
