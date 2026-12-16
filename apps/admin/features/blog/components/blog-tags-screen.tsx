'use client';

import {
  CreateBlogTagBodySchema,
  ListBlogTaxonomyQuerySchema,
  SlugSchema,
  type AdminBlogTag,
} from '@zappyo/validation';
import { Tags } from 'lucide-react';
import { useState, type JSX } from 'react';
import type { z } from 'zod';

import type { DataTableColumn, RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { AppForm, SlugField, TextField, useAppForm } from '@/components/form';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { savedMessageFor, WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useBlogTags,
  useCreateBlogTag,
  useDeleteBlogTag,
  useUpdateBlogTag,
} from '../api/blog-taxonomy.queries';
import { postsText, slugConflictOnField } from '../lib/taxonomy';

import {
  NameButton,
  TaxonomyDialog,
  TaxonomyScreen,
  type TaxonomyDialogProps,
} from './taxonomy-screen';

/** The create body's fields, with the slug always filled in (it follows the name until edited). */
const TagFormSchema = CreateBlogTagBodySchema.pick({ name: true }).extend({ slug: SlugSchema });

type TagValues = z.input<typeof TagFormSchema>;
type TagOutput = z.output<typeof TagFormSchema>;

const FIELD_LABELS = { name: 'Name', slug: 'Slug' };

/** Creates a blog tag or changes one. */
function BlogTagDialog({
  item,
  onClose,
  onStale,
  returnFocusTo,
  fallbackFocusTo,
}: TaxonomyDialogProps<AdminBlogTag>): JSX.Element {
  const form = useAppForm(
    TagFormSchema,
    item === null ? { name: '', slug: '' } : { name: item.name, slug: item.slug },
  );
  const [opened] = useState(item);
  const create = useCreateBlogTag();
  const update = useUpdateBlogTag();

  async function save(values: TagOutput): Promise<undefined> {
    const fields = { name: values.name, slug: values.slug };
    const saving =
      opened === null
        ? create.mutateAsync(fields)
        : update.mutateAsync({ id: opened.id, body: { ...fields, updatedAt: opened.updatedAt } });
    await saving.catch((error: unknown) => {
      throw slugConflictOnField(error, values, 'tag');
    });
    onClose();
    return undefined;
  }

  return (
    <TaxonomyDialog
      title={item === null ? 'New blog tag' : `Edit "${item.name}"`}
      description="Tags say what a post is about. A post can have several."
      isDirty={form.formState.isDirty}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      fallbackFocusTo={fallbackFocusTo}
    >
      <AppForm
        form={form}
        label={item === null ? 'New blog tag' : 'Blog tag'}
        onSave={save}
        saveLabel={item === null ? 'Create tag' : 'Save'}
        savedMessage={savedMessageFor(item === null ? 'Tag created' : 'Tag saved', true)}
        fieldLabels={FIELD_LABELS}
        onCancel={onClose}
        onReloadLatest={onStale}
      >
        <TextField<TagValues> name="name" label="Name" required autoComplete="off" />
        <SlugField<TagValues>
          name="slug"
          label="Slug"
          required
          sourceName="name"
          hint="Used in the blog's addresses that list a tag's posts."
        />
      </AppForm>
    </TaxonomyDialog>
  );
}

function tagColumns(
  onEdit: (tag: AdminBlogTag, opener: HTMLElement) => void,
): DataTableColumn<AdminBlogTag>[] {
  return [
    {
      id: 'name',
      header: 'Name',
      card: 'title',
      cell: (tag) => (
        <NameButton
          name={tag.name}
          address={tag.slug}
          onOpen={(opener) => {
            onEdit(tag, opener);
          }}
        />
      ),
    },
    {
      id: 'postsCount',
      header: 'Posts',
      align: 'end',
      widthClass: 'w-32',
      cell: (tag) => postsText(tag.postsCount),
    },
  ];
}

/**
 * `/blog/tags` (P4-AD-13; kyp/adminpanel/screens.md): the blog's tags with their posts, created and changed
 * in a dialog. Deleting a tag takes it off its posts.
 */
export function BlogTagsScreen(): JSX.Element {
  const state = useUrlTableState(ListBlogTaxonomyQuerySchema);
  const query = useBlogTags(state.params);
  const remove = useDeleteBlogTag();

  function deleteAction(tag: AdminBlogTag): RowAction {
    return {
      label: 'Delete…',
      destructive: true,
      confirm: {
        title: `Delete "${tag.name}"?`,
        description:
          tag.postsCount === 0
            ? 'No post has it. This cannot be undone.'
            : `It is taken off ${postsText(tag.postsCount)}, and deleted. This cannot be undone.`,
        confirmLabel: 'Delete tag',
        tone: 'danger',
      },
      onSelect: async () => {
        await remove.mutateAsync(tag.id);
        toast.success(`${tag.name} deleted. ${WEBSITE_UPDATE_NOTE}`);
      },
    };
  }

  return (
    <TaxonomyScreen
      title="Blog tags"
      description="Tags say what a post is about. A post can have several."
      label="Blog tags"
      subject="the blog tags"
      newLabel="New tag"
      emptyIcon={<Tags />}
      emptyTitle="No blog tags yet"
      emptyHint="Tags say what a post is about, such as Tips or Updates. Add the first one."
      query={query}
      state={state}
      columns={tagColumns}
      deleteAction={deleteAction}
      dialog={BlogTagDialog}
    />
  );
}
