'use client';

import type { AdminBlogPost } from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import type { JSX, ReactNode } from 'react';

import {
  AppForm,
  conflictAsFieldError,
  FormSection,
  MediaFormField,
  MultiSelectField,
  SelectField,
  SlugField,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { RichTextField } from '@/components/rich-text';
import { savedMessageFor } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import {
  useCreateBlogPost,
  useFetchLatestBlogPost,
  useUpdateBlogPost,
} from '../api/blog-posts.queries';
import {
  useBlogAuthorChoices,
  useBlogCategoryChoices,
  useBlogTagChoices,
} from '../api/blog-taxonomy.queries';
import {
  choicesWith,
  EMPTY_POST,
  POST_FIELD_LABELS,
  PostFormSchema,
  postFieldsOf,
  postValuesOf,
  type PostOutput,
  type PostValues,
} from '../lib/post-form';

import { RelatedPostsField } from './related-posts-field';

/** "Save" changes a live post at once; otherwise the post stays a draft until it is published. */
function saveLabelOf(post: AdminBlogPost | null): string {
  if (post === null) {
    return 'Create post';
  }
  return post.status === 'PUBLISHED' ? 'Save' : 'Save draft';
}

type PostFormProps =
  | { mode: 'create' }
  | {
      mode: 'edit';
      /** The post as last saved: its `updatedAt` is sent. */
      post: AdminBlogPost;
      /** After a save, an action, or loading the latest version following a stale save. */
      onSaved: (post: AdminBlogPost) => void;
      /** Shown to an SEO Manager without `blog.manage` (decision 0025 point 3). */
      readOnly?: boolean | undefined;
      /** Drawn under the form with whether it has unsaved changes: the Publishing card. */
      renderStatus?:
        ((hasUnsavedChanges: boolean, reload: () => Promise<void>) => ReactNode) | undefined;
    };

/**
 * The author, category and tag choices, with the post's own kept while the lists load. Read only, the lists
 * are not asked for: an SEO Manager may not read them, and only the post's own are shown.
 */
function useChoices(
  post: AdminBlogPost | null,
  readOnly: boolean,
): {
  authors: Array<{ value: string; label: string }>;
  categories: Array<{ value: string; label: string }>;
  tags: Array<{ value: string; label: string }>;
} {
  const authors = useBlogAuthorChoices(!readOnly);
  const categories = useBlogCategoryChoices(!readOnly);
  const tags = useBlogTagChoices(!readOnly);
  return {
    authors: choicesWith(authors.data?.data ?? [], post?.author ? [post.author] : []),
    categories: choicesWith(categories.data?.data ?? [], post?.category ? [post.category] : []),
    tags: choicesWith(tags.data?.data ?? [], post?.tags ?? []),
  };
}

/**
 * Create a blog post, or change it (P4-AD-12; kyp/adminpanel/screens.md, post editor): title, slug
 * (follows the title until edited), excerpt, rich text with links to games and categories chosen by name,
 * the featured image, author, category, tags and related posts. Every save keeps a revision. The status
 * changes only through the Publishing card.
 */
export function PostForm(props: PostFormProps): JSX.Element {
  const router = useRouter();
  const loaded = props.mode === 'edit' ? props.post : null;
  const readOnly = props.mode === 'edit' && props.readOnly === true;
  const form = useAppForm(PostFormSchema, loaded === null ? EMPTY_POST : postValuesOf(loaded));
  const create = useCreateBlogPost();
  const update = useUpdateBlogPost();
  const fetchLatest = useFetchLatestBlogPost();
  const choices = useChoices(loaded, readOnly);

  async function save(values: PostOutput): Promise<PostValues | undefined> {
    if (props.mode === 'create') {
      const created = await create.mutateAsync(postFieldsOf(values)).catch((error: unknown) => {
        throw conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
      });
      router.push(routes.blogPost(created.id));
      return undefined;
    }
    const saved = await update
      .mutateAsync({
        postId: props.post.id,
        body: { ...postFieldsOf(values), updatedAt: props.post.updatedAt },
      })
      .catch((error: unknown) => {
        throw conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
      });
    props.onSaved(saved);
    return postValuesOf(saved);
  }

  async function reloadLatest(): Promise<void> {
    if (props.mode === 'create') {
      return;
    }
    const latest = await fetchLatest(props.post.id);
    props.onSaved(latest);
    form.reset(postValuesOf(latest));
  }

  const isPublished = loaded?.status === 'PUBLISHED';
  return (
    <>
      <AppForm
        form={form}
        label={loaded === null ? 'New post' : 'Post'}
        onSave={save}
        saveLabel={saveLabelOf(loaded)}
        savedMessage={loaded === null ? 'Post created' : savedMessageFor('Post saved', isPublished)}
        fieldLabels={POST_FIELD_LABELS}
        readOnly={readOnly}
        onCancel={() => {
          router.push(routes.blogPosts());
        }}
        onReloadLatest={props.mode === 'create' ? undefined : reloadLatest}
      >
        <FormSection title="Post">
          <TextField<PostValues>
            name="title"
            label="Title"
            required
            readOnly={readOnly}
            autoComplete="off"
          />
          <SlugField<PostValues>
            name="slug"
            label="Slug"
            required
            readOnly={readOnly}
            sourceName="title"
            prefix="/blog/"
            hint="The post's address on the website, such as /blog/ten-winter-games."
            isPublished={isPublished}
          />
          <TextareaField<PostValues>
            name="excerpt"
            label="Excerpt"
            readOnly={readOnly}
            rows={3}
            recommendedLength={160}
            hint="One or two sentences for the blog's cards."
          />
          <RichTextField<PostValues>
            name="contentHtml"
            label="Content"
            readOnly={readOnly}
            tables
            internalLinks
            hint="Use Heading 2 for the main sections: headings 2 to 4 make the table of contents. Link to a game or category from the Link button."
          />
        </FormSection>
        <FormSection
          title="Details"
          description="A post needs an author and a featured image before it is published."
        >
          <MediaFormField<PostValues>
            name="featured"
            label="Featured image"
            kind="IMAGE"
            readOnly={readOnly}
            hint="Shown at the top of the post and on the blog's cards."
          />
          <SelectField<PostValues>
            name="authorId"
            label="Author"
            emptyLabel="No author"
            readOnly={readOnly}
            options={choices.authors}
          />
          <SelectField<PostValues>
            name="blogCategoryId"
            label="Category"
            emptyLabel="No category"
            readOnly={readOnly}
            options={choices.categories}
          />
          {choices.tags.length === 0 ? null : (
            <MultiSelectField<PostValues>
              name="tagIds"
              label="Tags"
              readOnly={readOnly}
              options={choices.tags}
            />
          )}
          <RelatedPostsField ownId={loaded?.id ?? null} readOnly={readOnly} />
        </FormSection>
      </AppForm>
      {props.mode === 'edit' && props.renderStatus !== undefined
        ? props.renderStatus(form.formState.isDirty, reloadLatest)
        : null}
    </>
  );
}
