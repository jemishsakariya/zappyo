'use client';

import {
  CreateBlogAuthorBodySchema,
  ListBlogTaxonomyQuerySchema,
  MediaAssetSummarySchema,
  SlugSchema,
  type AdminBlogAuthor,
} from '@zappyo/validation';
import { ImageOff, UserPen } from 'lucide-react';
import { useState, type JSX } from 'react';
import type { z } from 'zod';

import type { DataTableColumn, RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import {
  AppForm,
  MediaFormField,
  SlugField,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { savedMessageFor, WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useBlogAuthors,
  useCreateBlogAuthor,
  useDeleteBlogAuthor,
  useUpdateBlogAuthor,
} from '../api/blog-taxonomy.queries';
import { blockedDeleteText, postsText, slugConflictOnField } from '../lib/taxonomy';

import {
  NameButton,
  TaxonomyDialog,
  TaxonomyScreen,
  type TaxonomyDialogProps,
} from './taxonomy-screen';

/** The create body's fields, with the slug always filled in and the photo as the chosen file. */
const AuthorFormSchema = CreateBlogAuthorBodySchema.pick({ name: true, bio: true }).extend({
  slug: SlugSchema,
  avatar: MediaAssetSummarySchema.nullable(),
});

type AuthorValues = z.input<typeof AuthorFormSchema>;
type AuthorOutput = z.output<typeof AuthorFormSchema>;

const FIELD_LABELS = { name: 'Name', slug: 'Slug', bio: 'Bio', avatar: 'Photo' };

function valuesOf(author: AdminBlogAuthor | null): AuthorValues {
  return author === null
    ? { name: '', slug: '', bio: '', avatar: null }
    : { name: author.name, slug: author.slug, bio: author.bio, avatar: author.avatar };
}

/** Creates an author or changes one: name, slug, bio and photo. */
function BlogAuthorDialog({
  item,
  onClose,
  onStale,
  returnFocusTo,
  fallbackFocusTo,
}: TaxonomyDialogProps<AdminBlogAuthor>): JSX.Element {
  const form = useAppForm(AuthorFormSchema, valuesOf(item));
  const [opened] = useState(item);
  const create = useCreateBlogAuthor();
  const update = useUpdateBlogAuthor();

  async function save(values: AuthorOutput): Promise<undefined> {
    const fields = {
      name: values.name,
      slug: values.slug,
      bio: values.bio,
      avatarMediaId: values.avatar?.id ?? null,
    };
    const saving =
      opened === null
        ? create.mutateAsync(fields)
        : update.mutateAsync({ id: opened.id, body: { ...fields, updatedAt: opened.updatedAt } });
    await saving.catch((error: unknown) => {
      throw slugConflictOnField(error, values, 'author');
    });
    onClose();
    return undefined;
  }

  return (
    <TaxonomyDialog
      title={item === null ? 'New author' : `Edit "${item.name}"`}
      description="The byline of a post, with a short bio and a photo under the article."
      isDirty={form.formState.isDirty}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      fallbackFocusTo={fallbackFocusTo}
    >
      <AppForm
        form={form}
        label={item === null ? 'New author' : 'Author'}
        onSave={save}
        saveLabel={item === null ? 'Create author' : 'Save'}
        savedMessage={savedMessageFor(item === null ? 'Author created' : 'Author saved', true)}
        fieldLabels={FIELD_LABELS}
        onCancel={onClose}
        onReloadLatest={onStale}
      >
        <TextField<AuthorValues> name="name" label="Name" required autoComplete="off" />
        <SlugField<AuthorValues>
          name="slug"
          label="Slug"
          required
          sourceName="name"
          hint="A short name for the author in addresses."
        />
        <TextareaField<AuthorValues>
          name="bio"
          label="Bio"
          rows={4}
          recommendedLength={300}
          hint="Shown under the author's posts."
        />
        <MediaFormField<AuthorValues>
          name="avatar"
          label="Photo"
          kind="IMAGE"
          hint="A square image works best."
        />
      </AppForm>
    </TaxonomyDialog>
  );
}

function Avatar({ url }: { url: string | null }): JSX.Element {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-pill border border-line bg-surf2">
      {url === null ? (
        <ImageOff aria-hidden="true" className="size-4 text-mute" />
      ) : (
        // A resized variant from the media host; next/image has nothing to optimise.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      )}
    </span>
  );
}

function authorColumns(
  onEdit: (author: AdminBlogAuthor, opener: HTMLElement) => void,
): DataTableColumn<AdminBlogAuthor>[] {
  return [
    {
      id: 'name',
      header: 'Name',
      card: 'title',
      cell: (author) => (
        <div className="flex items-center gap-3">
          <Avatar url={author.avatar?.url ?? null} />
          <NameButton
            name={author.name}
            address={null}
            onOpen={(opener) => {
              onEdit(author, opener);
            }}
          />
        </div>
      ),
    },
    {
      id: 'postsCount',
      header: 'Posts',
      align: 'end',
      widthClass: 'w-32',
      cell: (author) => postsText(author.postsCount),
    },
  ];
}

/**
 * `/blog/authors` (P4-AD-13; kyp/adminpanel/screens.md): the blog's authors with their photo and posts,
 * created and changed in a dialog. An author of posts cannot be deleted.
 */
export function BlogAuthorsScreen(): JSX.Element {
  const state = useUrlTableState(ListBlogTaxonomyQuerySchema);
  const query = useBlogAuthors(state.params);
  const remove = useDeleteBlogAuthor();

  function deleteAction(author: AdminBlogAuthor): RowAction {
    const blocked = blockedDeleteText(author.postsCount, 'author');
    return {
      label: 'Delete…',
      destructive: true,
      confirm: {
        title: `Delete "${author.name}"?`,
        description: blocked ?? 'No post names this author. This cannot be undone.',
        confirmLabel: 'Delete author',
        tone: 'danger',
        confirmDisabled: blocked !== null,
      },
      onSelect: async () => {
        await remove.mutateAsync(author.id);
        toast.success(`${author.name} deleted. ${WEBSITE_UPDATE_NOTE}`);
      },
    };
  }

  return (
    <TaxonomyScreen
      title="Blog authors"
      description="The people who write the blog: each post shows its author's name, bio and photo."
      label="Blog authors"
      subject="the blog authors"
      newLabel="New author"
      emptyIcon={<UserPen />}
      emptyTitle="No authors yet"
      emptyHint="A post needs an author before it is published. Add the first one."
      query={query}
      state={state}
      columns={authorColumns}
      deleteAction={deleteAction}
      dialog={BlogAuthorDialog}
    />
  );
}
