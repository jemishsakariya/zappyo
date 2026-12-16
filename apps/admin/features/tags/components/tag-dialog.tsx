'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CreateTagBodySchema, SlugSchema, type AdminTag } from '@zappyo/validation';
import { useState, type JSX, type RefObject } from 'react';
import type { z } from 'zod';

import { Dialog, DialogContent } from '@zappyo/ui';

import {
  AppForm,
  CheckboxField,
  conflictAsFieldError,
  SlugField,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { SeoFieldsCard } from '@/features/seo';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import { savedMessageFor } from '@/lib/public-site';

import { tagKeys, useCreateTag, useUpdateTag } from '../api/tags.queries';

/** The create body's fields, with the slug always filled in (it follows the name until edited). */
export const TagFormSchema = CreateTagBodySchema.pick({
  name: true,
  description: true,
  isVisible: true,
}).extend({ slug: SlugSchema });

type TagValues = z.input<typeof TagFormSchema>;
type TagOutput = z.output<typeof TagFormSchema>;

const FIELD_LABELS = {
  name: 'Name',
  slug: 'Slug',
  description: 'Description',
  isVisible: 'Shown on the website',
};

const EMPTY: TagValues = { name: '', slug: '', description: '', isVisible: true };

function valuesOf(tag: AdminTag): TagValues {
  return { name: tag.name, slug: tag.slug, description: tag.description, isVisible: tag.isVisible };
}

type TagDialogProps = {
  /** The tag to change, or `null` for a new one. */
  tag: AdminTag | null;
  onClose: () => void;
  /** After someone else changed the tag: the table loads again, and the dialog closes. */
  onStale: () => Promise<void>;
  /** The button that opened the dialog, which gets focus back. */
  returnFocusTo: RefObject<HTMLElement | null>;
  /** Gets focus when that button is gone (the tag moved to another page of the table). */
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/**
 * Creates a tag or changes one, in a dialog over the tags table (kyp/adminpanel/screens.md, tags). The
 * usual form: Save on when something changed, a taken slug on the slug field, and closing with unsaved
 * changes asks first.
 */
export function TagDialog({
  tag,
  onClose,
  onStale,
  returnFocusTo,
  fallbackFocusTo,
}: TagDialogProps): JSX.Element {
  const form = useAppForm(TagFormSchema, tag === null ? EMPTY : valuesOf(tag));
  // The version the dialog started from: a newer one saved by someone else makes the save stale.
  const [opened] = useState(tag);
  const create = useCreateTag();
  const update = useUpdateTag();
  const queryClient = useQueryClient();

  async function save(values: TagOutput): Promise<undefined> {
    const fields = {
      name: values.name,
      slug: values.slug,
      description: values.description,
      isVisible: values.isVisible,
    };
    const saving =
      opened === null
        ? create.mutateAsync(fields)
        : update.mutateAsync({
            tagId: opened.id,
            body: { ...fields, updatedAt: opened.updatedAt },
          });
    await saving.catch((error: unknown) => {
      throw conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
    });
    onClose();
    return undefined;
  }

  function closeUnlessKept(): void {
    if (!form.formState.isDirty || window.confirm(UNSAVED_CHANGES_MESSAGE)) {
      onClose();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          closeUnlessKept();
        }
      }}
    >
      <DialogContent
        title={tag === null ? 'New tag' : `Edit "${tag.name}"`}
        description="Tags describe what a game is like. A game can have several."
        className="max-w-180"
        onCloseAutoFocus={(event) => {
          const target =
            returnFocusTo.current?.isConnected === true
              ? returnFocusTo.current
              : fallbackFocusTo.current;
          if (target !== null) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        <AppForm
          form={form}
          label={tag === null ? 'New tag' : 'Tag'}
          onSave={save}
          saveLabel={tag === null ? 'Create tag' : 'Save'}
          savedMessage={tag === null ? 'Tag created' : savedMessageFor('Tag saved', tag.isVisible)}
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
            prefix="/tag/"
            hint="The end of the tag's address on the website."
            isPublished={tag?.isVisible === true}
          />
          <TextareaField<TagValues>
            name="description"
            label="Description"
            rows={3}
            recommendedLength={300}
            hint="Shown on the tag's page."
          />
          <CheckboxField<TagValues>
            name="isVisible"
            label="Shown on the website"
            hint="A hidden tag stays on its games, but the website does not list it."
          />
        </AppForm>
        {tag === null ? (
          <p className="text-body-sm text-mute">
            Its SEO fields and the switch that keeps it out of search results come once it is
            created.
          </p>
        ) : (
          <SeoFieldsCard
            target="tag"
            entityId={tag.id}
            isOnWebsite={tag.isVisible}
            onSaved={() => {
              // The table shows the index switch.
              void queryClient.invalidateQueries({ queryKey: tagKeys.lists() });
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
