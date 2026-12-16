'use client';

import {
  CreateBlogCategoryBodySchema,
  ListBlogTaxonomyQuerySchema,
  SlugSchema,
  publicPaths,
  type AdminBlogCategory,
} from '@zappyo/validation';
import { FolderTree } from 'lucide-react';
import { useState, type JSX } from 'react';
import type { z } from 'zod';

import type { DataTableColumn, RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import {
  AppForm,
  NumberField,
  SlugField,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { savedMessageFor, WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useBlogCategories,
  useCreateBlogCategory,
  useDeleteBlogCategory,
  useUpdateBlogCategory,
} from '../api/blog-taxonomy.queries';
import { blockedDeleteText, postsText, slugConflictOnField } from '../lib/taxonomy';

import {
  NameButton,
  TaxonomyDialog,
  TaxonomyScreen,
  type TaxonomyDialogProps,
} from './taxonomy-screen';

/** The create body's fields, with the slug always filled in (it follows the name until edited). */
const CategoryFormSchema = CreateBlogCategoryBodySchema.pick({
  name: true,
  description: true,
  sortOrder: true,
}).extend({ slug: SlugSchema });

type CategoryValues = z.input<typeof CategoryFormSchema>;
type CategoryOutput = z.output<typeof CategoryFormSchema>;

const FIELD_LABELS = { name: 'Name', slug: 'Slug', description: 'Description', sortOrder: 'Order' };

function valuesOf(category: AdminBlogCategory | null): CategoryValues {
  return category === null
    ? { name: '', slug: '', description: '', sortOrder: 0 }
    : {
        name: category.name,
        slug: category.slug,
        description: category.description,
        sortOrder: category.sortOrder,
      };
}

/** Creates a blog category or changes one. A category's page is public from the start. */
function BlogCategoryDialog({
  item,
  onClose,
  onStale,
  returnFocusTo,
  fallbackFocusTo,
}: TaxonomyDialogProps<AdminBlogCategory>): JSX.Element {
  const form = useAppForm(CategoryFormSchema, valuesOf(item));
  // The version the dialog started from: a newer one saved by someone else makes the save stale.
  const [opened] = useState(item);
  const create = useCreateBlogCategory();
  const update = useUpdateBlogCategory();

  async function save(values: CategoryOutput): Promise<undefined> {
    const fields = {
      name: values.name,
      slug: values.slug,
      description: values.description,
      sortOrder: values.sortOrder,
    };
    const saving =
      opened === null
        ? create.mutateAsync(fields)
        : update.mutateAsync({ id: opened.id, body: { ...fields, updatedAt: opened.updatedAt } });
    await saving.catch((error: unknown) => {
      throw slugConflictOnField(error, values, 'category');
    });
    onClose();
    return undefined;
  }

  return (
    <TaxonomyDialog
      title={item === null ? 'New blog category' : `Edit "${item.name}"`}
      description="Each post can have one category. A category has its own page listing its posts."
      isDirty={form.formState.isDirty}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      fallbackFocusTo={fallbackFocusTo}
    >
      <AppForm
        form={form}
        label={item === null ? 'New blog category' : 'Blog category'}
        onSave={save}
        saveLabel={item === null ? 'Create category' : 'Save'}
        savedMessage={savedMessageFor(item === null ? 'Category created' : 'Category saved', true)}
        fieldLabels={FIELD_LABELS}
        onCancel={onClose}
        onReloadLatest={onStale}
      >
        <TextField<CategoryValues> name="name" label="Name" required autoComplete="off" />
        <SlugField<CategoryValues>
          name="slug"
          label="Slug"
          required
          sourceName="name"
          prefix="/blog/category/"
          hint="The end of the category's address on the website."
          isPublished={item !== null}
        />
        <TextareaField<CategoryValues>
          name="description"
          label="Description"
          rows={3}
          recommendedLength={300}
          hint="Shown on the category's page."
        />
        <NumberField<CategoryValues>
          name="sortOrder"
          label="Order"
          required
          min={0}
          max={100_000}
          hint="Lower numbers come first in the blog's category list."
        />
      </AppForm>
    </TaxonomyDialog>
  );
}

function categoryColumns(
  onEdit: (category: AdminBlogCategory, opener: HTMLElement) => void,
): DataTableColumn<AdminBlogCategory>[] {
  return [
    {
      id: 'name',
      header: 'Name',
      card: 'title',
      cell: (category) => (
        <NameButton
          name={category.name}
          address={publicPaths.blogCategory(category.slug)}
          onOpen={(opener) => {
            onEdit(category, opener);
          }}
        />
      ),
    },
    {
      id: 'postsCount',
      header: 'Posts',
      align: 'end',
      widthClass: 'w-32',
      cell: (category) => postsText(category.postsCount),
    },
    {
      id: 'sortOrder',
      header: 'Order',
      align: 'end',
      widthClass: 'w-24',
      cell: (category) => String(category.sortOrder),
    },
  ];
}

/**
 * `/blog/categories` (P4-AD-13; kyp/adminpanel/screens.md): the blog's categories with their posts, in
 * their order, created and changed in a dialog. A category posts still use cannot be deleted.
 */
export function BlogCategoriesScreen(): JSX.Element {
  const state = useUrlTableState(ListBlogTaxonomyQuerySchema);
  const query = useBlogCategories(state.params);
  const remove = useDeleteBlogCategory();

  function deleteAction(category: AdminBlogCategory): RowAction {
    const blocked = blockedDeleteText(category.postsCount, 'category');
    return {
      label: 'Delete…',
      destructive: true,
      confirm: {
        title: `Delete "${category.name}"?`,
        description:
          blocked ??
          `Its page ${publicPaths.blogCategory(category.slug)} shows “Page not found”. This cannot be undone.`,
        confirmLabel: 'Delete category',
        tone: 'danger',
        confirmDisabled: blocked !== null,
      },
      onSelect: async () => {
        await remove.mutateAsync(category.id);
        toast.success(`${category.name} deleted. ${WEBSITE_UPDATE_NOTE}`);
      },
    };
  }

  return (
    <TaxonomyScreen
      title="Blog categories"
      description="Group the blog's posts by subject. Each category has its own page on the website."
      label="Blog categories"
      subject="the blog categories"
      newLabel="New category"
      emptyIcon={<FolderTree />}
      emptyTitle="No blog categories yet"
      emptyHint="A category groups posts by subject, such as News or Guides. Add the first one."
      query={query}
      state={state}
      columns={categoryColumns}
      deleteAction={deleteAction}
      dialog={BlogCategoryDialog}
    />
  );
}
