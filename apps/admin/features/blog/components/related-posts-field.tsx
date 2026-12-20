'use client';

import {
  BLOG_POST_MAX_RELATED,
  type AdminBlogPostSummary,
  type BlogPostReference,
} from '@zappyo/validation';
import { ListPlus, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type JSX, type RefObject } from 'react';
import { useController, useFormContext } from 'react-hook-form';

import { Button, Dialog, DialogClose, DialogContent, IconButton, Input } from '@zappyo/ui';

import { SEARCH_DEBOUNCE_MS } from '@/components/data-table/data-table-toolbar';
import { FieldMessage, messageIdOf } from '@/components/form/field-message';
import { useField } from '@/components/form/use-field';
import { SortableList } from '@/components/sortable';
import { StatusBadge } from '@/components/status-badge';

import { useBlogPosts } from '../api/blog-posts.queries';
import type { PostValues } from '../lib/post-form';

/** How many matching posts the picker shows at once. */
const SHOWN_POST_MATCHES = 20;

function referenceOf(post: AdminBlogPostSummary): BlogPostReference {
  return { id: post.id, slug: post.slug, title: post.title, status: post.status };
}

/** The search and the matching posts, each with Add; mounted only while the dialog is open. */
function PickerBody({
  chosen,
  ownId,
  onAdd,
}: {
  chosen: readonly BlogPostReference[];
  ownId: string | null;
  onAdd: (post: BlogPostReference) => void;
}): JSX.Element {
  const searchId = useId();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(text.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text]);
  const search = useBlogPosts({
    ...(query === '' ? {} : { q: query }),
    page: 1,
    pageSize: SHOWN_POST_MATCHES,
    deleted: 'exclude',
    sort: 'title',
  });
  const chosenIds = new Set(chosen.map((post) => post.id));
  const posts = (search.data?.data ?? []).filter((post) => post.id !== ownId);
  const isFull = chosen.length >= BLOG_POST_MAX_RELATED;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={searchId} className="text-body-sm font-semibold text-ink">
          Find posts
        </label>
        <Input
          id={searchId}
          type="search"
          value={text}
          autoComplete="off"
          maxLength={100}
          placeholder="Title or slug"
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </div>
      {search.isPending ? <p className="text-body-sm text-mute">Searching…</p> : null}
      {search.isError ? (
        <p role="alert" className="text-body-sm text-danger">
          The posts could not load. Change the search to try again.
        </p>
      ) : null}
      {search.isSuccess && posts.length === 0 ? (
        <p className="text-body-sm text-mute">No other post matches.</p>
      ) : null}
      {posts.length === 0 ? null : (
        <ul aria-label="Matching posts" className="flex flex-col divide-y divide-line">
          {posts.map((post) => {
            const isChosen = chosenIds.has(post.id);
            return (
              <li key={post.id} className="flex min-h-11 items-center gap-3 py-2">
                <span className="min-w-0 flex-1 truncate text-body-sm font-semibold text-ink">
                  {post.title}
                </span>
                <StatusBadge kind="content" status={post.status} />
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  disabled={isChosen || isFull}
                  aria-label={isChosen ? `${post.title} added` : `Add ${post.title}`}
                  onClick={() => {
                    onAdd(referenceOf(post));
                  }}
                >
                  {isChosen ? 'Added' : 'Add'}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surf pt-4">
        <p aria-live="polite" className="mr-auto text-body-sm text-mute">
          {chosen.length} of at most {BLOG_POST_MAX_RELATED} chosen.
        </p>
        <DialogClose asChild>
          <Button type="button" variant="accent">
            Done
          </Button>
        </DialogClose>
      </div>
    </div>
  );
}

function RelatedPostPicker({
  open,
  onOpenChange,
  chosen,
  ownId,
  onAdd,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chosen: readonly BlogPostReference[];
  ownId: string | null;
  onAdd: (post: BlogPostReference) => void;
  returnFocusTo: RefObject<HTMLElement | null>;
}): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Add related posts"
        className="max-w-2xl"
        onCloseAutoFocus={(event) => {
          if (returnFocusTo.current) {
            event.preventDefault();
            returnFocusTo.current.focus();
          }
        }}
      >
        <PickerBody chosen={chosen} ownId={ownId} onAdd={onAdd} />
      </DialogContent>
    </Dialog>
  );
}

/**
 * The manual related posts (P4-AD-12): chosen by title from the other posts, ordered by dragging, removed
 * one by one. The website shows the published ones in this order, else the newest of the same category.
 */
export function RelatedPostsField({
  ownId,
  readOnly = false,
}: {
  /** The post being edited, which cannot be its own related post; `null` for a new post. */
  ownId: string | null;
  readOnly?: boolean | undefined;
}): JSX.Element {
  const { control } = useFormContext<PostValues>();
  const { field } = useController({ control, name: 'relatedPosts' });
  const hint = `Shown under the article in this order, ${String(BLOG_POST_MAX_RELATED)} at most; only the published ones. With none chosen, the newest posts of the same category are shown.`;
  const { id, error } = useField<PostValues>('relatedPosts', hint);
  const [picking, setPicking] = useState(false);
  const addButton = useRef<HTMLElement | null>(null);
  const posts: BlogPostReference[] = field.value;

  function change(next: BlogPostReference[]): void {
    field.onChange(next);
    field.onBlur();
  }

  return (
    <fieldset className="flex flex-col gap-3" aria-describedby={messageIdOf(id, hint, error)}>
      <legend className="text-body-sm font-semibold text-ink">Related posts</legend>
      {posts.length === 0 ? (
        <p className="text-body-sm text-mute">None chosen.</p>
      ) : (
        <SortableList
          label="Related posts"
          items={posts}
          disabled={readOnly}
          getId={(post) => post.id}
          getLabel={(post) => post.title}
          onReorder={(orderedIds) => {
            const byId = new Map(posts.map((post) => [post.id, post]));
            change(orderedIds.flatMap((postId) => byId.get(postId) ?? []));
            return Promise.resolve();
          }}
          renderItem={(post) => (
            <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-0 flex-1 truncate text-body font-medium">{post.title}</span>
              <StatusBadge kind="content" status={post.status} />
              <IconButton
                aria-label={`Remove ${post.title}`}
                className="size-8"
                disabled={readOnly}
                onClick={() => {
                  change(posts.filter((item) => item.id !== post.id));
                }}
              >
                <X />
              </IconButton>
            </div>
          )}
        />
      )}
      {readOnly ? null : (
        <div>
          <Button
            type="button"
            disabled={posts.length >= BLOG_POST_MAX_RELATED}
            onClick={(event) => {
              addButton.current = event.currentTarget;
              setPicking(true);
            }}
          >
            <ListPlus aria-hidden="true" />
            Add related posts…
          </Button>
        </div>
      )}
      <FieldMessage id={id} error={error} hint={hint} />
      <RelatedPostPicker
        open={picking}
        onOpenChange={setPicking}
        chosen={posts}
        ownId={ownId}
        returnFocusTo={addButton}
        onAdd={(post) => {
          change([...posts, post]);
        }}
      />
    </fieldset>
  );
}
