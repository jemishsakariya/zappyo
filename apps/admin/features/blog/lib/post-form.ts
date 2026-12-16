import {
  BLOG_POST_MAX_RELATED,
  BLOG_POST_MAX_TAGS,
  BlogPostReferenceSchema,
  BlogPostSlugSchema,
  CreateBlogPostBodySchema,
  IdSchema,
  MediaAssetSummarySchema,
  type AdminBlogPost,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * The blog post editor's values and publish rules (P4-AD-12). The status changes only through the
 * actions (publish, schedule, unpublish), never through the form.
 */

/**
 * The form's fields: the create body's, with the slug always filled in (it follows the title), the
 * featured image as the chosen file (so the form can show it) and the related posts with their titles.
 */
export const PostFormSchema = CreateBlogPostBodySchema.pick({
  title: true,
  excerpt: true,
  contentHtml: true,
}).extend({
  slug: BlogPostSlugSchema,
  featured: MediaAssetSummarySchema.nullable(),
  authorId: IdSchema.nullable(),
  blogCategoryId: IdSchema.nullable(),
  tagIds: z
    .array(IdSchema)
    .max(BLOG_POST_MAX_TAGS, `Choose at most ${String(BLOG_POST_MAX_TAGS)} tags.`),
  relatedPosts: z
    .array(BlogPostReferenceSchema)
    .max(BLOG_POST_MAX_RELATED, `Choose at most ${String(BLOG_POST_MAX_RELATED)} related posts.`),
});

export type PostValues = z.input<typeof PostFormSchema>;
export type PostOutput = z.output<typeof PostFormSchema>;

export const POST_FIELD_LABELS = {
  title: 'Title',
  slug: 'Slug',
  excerpt: 'Excerpt',
  contentHtml: 'Content',
  featured: 'Featured image',
  authorId: 'Author',
  blogCategoryId: 'Category',
  tagIds: 'Tags',
  relatedPosts: 'Related posts',
};

export const EMPTY_POST: PostValues = {
  title: '',
  slug: '',
  excerpt: '',
  contentHtml: '',
  featured: null,
  authorId: null,
  blogCategoryId: null,
  tagIds: [],
  relatedPosts: [],
};

export function postValuesOf(post: AdminBlogPost): PostValues {
  return {
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt,
    contentHtml: post.contentHtml,
    featured: post.featured,
    authorId: post.author?.id ?? null,
    blogCategoryId: post.category?.id ?? null,
    tagIds: post.tags.map((tag) => tag.id),
    relatedPosts: post.relatedPosts,
  };
}

/** The fields both saves send. The editor document is not sent: the editor works in HTML. */
export function postFieldsOf(values: PostOutput): {
  title: string;
  slug: string;
  excerpt: string;
  contentHtml: string;
  featuredMediaId: string | null;
  authorId: string | null;
  blogCategoryId: string | null;
  tagIds: string[];
  relatedPostIds: string[];
} {
  return {
    title: values.title,
    slug: values.slug,
    excerpt: values.excerpt,
    contentHtml: values.contentHtml,
    featuredMediaId: values.featured?.id ?? null,
    authorId: values.authorId,
    blogCategoryId: values.blogCategoryId,
    tagIds: values.tagIds,
    relatedPostIds: values.relatedPosts.map((post) => post.id),
  };
}

/**
 * What a saved post still lacks to be published or scheduled: an author and a featured image (the blog's
 * cards and the article's byline need them; P4-AD-12). Empty when it may go live.
 */
export function missingForPublish(
  post: Pick<AdminBlogPost, 'author' | 'featuredMediaId'>,
): string[] {
  return [
    ...(post.author === null ? ['an author'] : []),
    ...(post.featuredMediaId === null ? ['a featured image'] : []),
  ];
}

/** The choices of a select: the fetched list, with the current choice kept even if it is not in it. */
export function choicesWith(
  fetched: ReadonlyArray<{ id: string; name: string }>,
  current: ReadonlyArray<{ id: string; name: string }>,
): Array<{ value: string; label: string }> {
  const known = new Set(fetched.map((item) => item.id));
  return [...fetched, ...current.filter((item) => !known.has(item.id))].map((item) => ({
    value: item.id,
    label: item.name,
  }));
}
