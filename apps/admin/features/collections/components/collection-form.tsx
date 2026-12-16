'use client';

import {
  CreateCollectionBodySchema,
  MediaAssetSummarySchema,
  SlugSchema,
  type AdminCollection,
} from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import type { z } from 'zod';

import {
  AppForm,
  conflictAsFieldError,
  FormSection,
  MediaFormField,
  RadioField,
  SlugField,
  TextField,
  useAppForm,
} from '@/components/form';
import { RichTextField } from '@/components/rich-text';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import {
  useCreateCollection,
  useFetchLatestCollection,
  useUpdateCollection,
} from '../api/collections.queries';

/**
 * The fields of the form: the create body's, with the slug always filled in (it follows the title) and
 * the cover as the chosen image so the form can show it. The save sends its id.
 */
export const CollectionFormSchema = CreateCollectionBodySchema.pick({
  title: true,
  descriptionHtml: true,
  status: true,
}).extend({
  slug: SlugSchema,
  cover: MediaAssetSummarySchema.nullable(),
});

type CollectionValues = z.input<typeof CollectionFormSchema>;
type CollectionOutput = z.output<typeof CollectionFormSchema>;

const FIELD_LABELS = {
  title: 'Title',
  slug: 'Slug',
  descriptionHtml: 'Description',
  cover: 'Cover image',
  status: 'Visibility',
};

const EMPTY: CollectionValues = {
  title: '',
  slug: '',
  descriptionHtml: '',
  cover: null,
  status: 'DRAFT',
};

function valuesOf(collection: AdminCollection): CollectionValues {
  return {
    title: collection.title,
    slug: collection.slug,
    descriptionHtml: collection.descriptionHtml,
    cover: collection.cover,
    status: collection.status,
  };
}

/**
 * The fields both saves send: the cover as its id. The index switch is not here: it is in the SEO card
 * (P4-AD-02), and a new collection starts indexable.
 */
function sharedFields(values: CollectionOutput) {
  return {
    title: values.title,
    slug: values.slug,
    descriptionHtml: values.descriptionHtml,
    coverMediaId: values.cover?.id ?? null,
    status: values.status,
  };
}

type CollectionFormProps =
  | { mode: 'create' }
  | {
      mode: 'edit';
      /** The collection as last saved, by this form or by the games list: its `updatedAt` is sent. */
      collection: AdminCollection;
      /** After a save, or after loading the latest version following a stale save. */
      onSaved: (collection: AdminCollection) => void;
      /** Shown to an SEO Manager without `collections.manage` (decision 0025 point 3). */
      readOnly?: boolean | undefined;
    };

/**
 * Create a collection, or change its details (P3-AD-05; kyp/adminpanel/screens.md, collection form). The
 * slug follows the title until it is edited; a slug another collection uses shows on the slug field. The
 * games are saved on their own, by the list under the form.
 */
export function CollectionForm(props: CollectionFormProps): JSX.Element {
  const router = useRouter();
  const loaded = props.mode === 'edit' ? props.collection : null;
  const readOnly = props.mode === 'edit' && props.readOnly === true;
  const form = useAppForm(CollectionFormSchema, loaded === null ? EMPTY : valuesOf(loaded));
  const create = useCreateCollection();
  const update = useUpdateCollection();
  const fetchLatest = useFetchLatestCollection();

  async function save(values: CollectionOutput): Promise<CollectionValues | undefined> {
    if (props.mode === 'create') {
      const created = await create.mutateAsync(sharedFields(values)).catch((error: unknown) => {
        throw conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
      });
      router.push(routes.collection(created.id));
      return undefined;
    }
    const saved = await update
      .mutateAsync({
        collectionId: props.collection.id,
        body: { ...sharedFields(values), updatedAt: props.collection.updatedAt },
      })
      .catch((error: unknown) => {
        throw conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
      });
    props.onSaved(saved);
    return valuesOf(saved);
  }

  return (
    <AppForm
      form={form}
      label={loaded === null ? 'New collection' : 'Collection'}
      onSave={save}
      saveLabel={loaded === null ? 'Create collection' : 'Save'}
      savedMessage={
        loaded === null ? 'Collection created' : `Collection saved. ${WEBSITE_UPDATE_NOTE}`
      }
      fieldLabels={FIELD_LABELS}
      readOnly={readOnly}
      onCancel={() => {
        router.push(routes.collections());
      }}
      onReloadLatest={
        props.mode === 'create'
          ? undefined
          : async () => {
              const latest = await fetchLatest(props.collection.id);
              props.onSaved(latest);
              form.reset(valuesOf(latest));
            }
      }
    >
      <FormSection title="Details">
        <TextField<CollectionValues>
          name="title"
          label="Title"
          required
          readOnly={readOnly}
          autoComplete="off"
        />
        <SlugField<CollectionValues>
          name="slug"
          label="Slug"
          required
          readOnly={readOnly}
          sourceName="title"
          prefix="/collection/"
          hint="The end of the collection's address on the website."
          isPublished={props.mode === 'edit' && props.collection.status === 'PUBLISHED'}
        />
        <RichTextField<CollectionValues>
          name="descriptionHtml"
          label="Description"
          readOnly={readOnly}
          hint="Shown at the top of the collection page."
        />
        <MediaFormField<CollectionValues>
          name="cover"
          label="Cover image"
          kind="IMAGE"
          readOnly={readOnly}
          hint="A wide image for the top of the collection page and for sharing."
        />
      </FormSection>
      <FormSection title="On the website">
        <RadioField<CollectionValues>
          name="status"
          label="Visibility"
          readOnly={readOnly}
          options={[
            { value: 'DRAFT', label: 'Draft', hint: 'Only admins see it.' },
            {
              value: 'PUBLISHED',
              label: 'Published',
              hint: 'Its page is on the website, and it can be a homepage row.',
            },
          ]}
        />
      </FormSection>
    </AppForm>
  );
}
