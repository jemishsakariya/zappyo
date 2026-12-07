'use client';

import { ListTagsQuerySchema, type AdminTag } from '@zappyo/validation';
import { useEffect, useId, useState, type JSX, type RefObject } from 'react';

import { Input } from '@zappyo/ui';

import { SEARCH_DEBOUNCE_MS } from '@/components/data-table/data-table-toolbar';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { toast } from '@/components/feedback/toast-store';

import { useMergeTag, useTags } from '../api/tags.queries';

/** How many matching tags the search shows: enough to pick from, short enough to read. */
const SHOWN_MATCHES = 10;

type TargetTagSearchProps = {
  source: AdminTag;
  chosen: AdminTag | null;
  onChoose: (tag: AdminTag) => void;
};

/** Finds the tag to merge into: a search, then a short list of matching tags to choose one from. */
function TargetTagSearch({ source, chosen, onChoose }: TargetTagSearchProps): JSX.Element {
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
  const tags = useTags(
    ListTagsQuerySchema.parse({
      ...(query === '' ? {} : { q: query }),
      pageSize: SHOWN_MATCHES + 1,
    }),
  );
  const page = tags.data?.data ?? [];
  const others = page.filter((tag) => tag.id !== source.id);
  // More than the page holds match (so more than SHOWN_MATCHES other tags), or the page has too many.
  const hasMore = (tags.data?.meta.total ?? 0) > page.length || others.length > SHOWN_MATCHES;

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={searchId} className="text-body-sm font-semibold">
        Find the tag to merge into
      </label>
      <Input
        id={searchId}
        type="search"
        value={text}
        autoComplete="off"
        maxLength={100}
        placeholder="Name or slug"
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <fieldset className="flex flex-col gap-1">
        <legend className="sr-only">Merge into (required)</legend>
        {tags.isPending ? <p className="text-body-sm text-mute">Searching…</p> : null}
        {tags.isError ? (
          <p role="alert" className="text-body-sm text-danger">
            The tags could not load. Type again to retry.
          </p>
        ) : null}
        {tags.isSuccess && others.length === 0 ? (
          <p className="text-body-sm text-mute">No other tag matches.</p>
        ) : null}
        {others.slice(0, SHOWN_MATCHES).map((tag) => (
          <label key={tag.id} className="flex min-h-11 items-center gap-3 text-body">
            <input
              type="radio"
              name={`${searchId}-target`}
              className="size-4 accent-acc"
              checked={chosen?.id === tag.id}
              onChange={() => {
                onChoose(tag);
              }}
            />
            <span>
              {tag.name} <span className="text-mute">/{tag.slug}</span>
            </span>
          </label>
        ))}
        {hasMore ? (
          <p className="text-body-sm text-mute">More tags match. Type more of the name.</p>
        ) : null}
      </fieldset>
    </div>
  );
}

type MergeTagDialogProps = {
  tag: AdminTag;
  onClose: () => void;
  returnFocusTo: RefObject<HTMLElement | null>;
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/**
 * Merges a duplicate tag into another (kyp/adminpanel/conventions.md section 4): every game with it gets
 * the other tag instead, once, and it is deleted. The admin types its name.
 */
export function MergeTagDialog({
  tag,
  onClose,
  returnFocusTo,
  fallbackFocusTo,
}: MergeTagDialogProps): JSX.Element {
  const [target, setTarget] = useState<AdminTag | null>(null);
  const merge = useMergeTag();
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      returnFocusTo={returnFocusTo}
      fallbackFocusTo={fallbackFocusTo}
      title={`Merge "${tag.name}" into another tag?`}
      description={`Its games get the tag you choose instead, and "${tag.name}" is deleted. This cannot be undone.`}
      confirmLabel="Merge tags"
      tone="danger"
      typedConfirmation={tag.name}
      confirmDisabled={target === null}
      onConfirm={async () => {
        if (target === null) {
          return;
        }
        await merge.mutateAsync({ tagId: tag.id, targetTagId: target.id });
        toast.success(`${tag.name} merged into ${target.name}`);
      }}
    >
      <TargetTagSearch source={tag} chosen={target} onChoose={setTarget} />
      {target === null ? null : (
        <p className="text-body-sm" aria-live="polite">
          {`Games tagged "${tag.name}" get "${target.name}" instead (a game with both keeps it once). "${tag.name}" is deleted.`}
        </p>
      )}
    </ConfirmDialog>
  );
}
