'use client';

import {
  CreateCategoryBodySchema,
  IdSchema,
  MediaAssetSummarySchema,
  SlugSchema,
  type AdminCategory,
} from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import type { z } from 'zod';

import { Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import {
  AppForm,
  CheckboxField,
  conflictAsFieldError,
  FormSection,
  MediaFormField,
  SelectField,
  SlugField,
  TextField,
  useAppForm,
} from '@/components/form';
import { RichTextField } from '@/components/rich-text';
import { routes } from '@/lib/routes';
import { savedMessageFor } from '@/lib/public-site';

import {
  useCategoryTree,
  useCreateCategory,
  useFetchLatestCategory,
  useUpdateCategory,
} from '../api/categories.queries';
import { parentOptions } from '../lib/category-choices';

/**
 * The fields of the form: the create body's, with the slug always filled in (it follows the name), and the
 * icon and banner as the chosen files so the form can show them. The save sends their ids.
 */
export const CategoryFormSchema = CreateCategoryBodySchema.pick({
  name: true,
  descriptionHtml: true,
  isVisible: true,
  isFeatured: true,
}).extend({
  slug: SlugSchema,
  parentId: IdSchema.nullable(),
  icon: MediaAssetSummarySchema.nullable(),
  banner: MediaAssetSummarySchema.nullable(),
});

type CategoryValues = z.input<typeof CategoryFormSchema>;
type CategoryOutput = z.output<typeof CategoryFormSchema>;

const FIELD_LABELS = {
  name: 'Name',
  slug: 'Slug',
  parentId: 'Parent',
  icon: 'Icon',
  banner: 'Banner',
  descriptionHtml: 'Description',
  isVisible: 'Shown on the website',
  isFeatured: 'Featured',
};

const EMPTY: CategoryValues = {
  name: '',
  slug: '',
  parentId: null,
  icon: null,
  banner: null,
  descriptionHtml: '',
  isVisible: true,
  isFeatured: false,
};

function valuesOf(category: AdminCategory): CategoryValues {
  return {
    name: category.name,
    slug: category.slug,
    parentId: category.parentId,
    icon: category.icon,
    banner: category.banner,
    descriptionHtml: category.descriptionHtml,
    isVisible: category.isVisible,
    isFeatured: category.isFeatured,
  };
}

/** The fields both saves send: the files as their ids. */
function sharedFields(values: CategoryOutput) {
  return {
    name: values.name,
    slug: values.slug,
    descriptionHtml: values.descriptionHtml,
    iconMediaId: values.icon?.id ?? null,
    bannerMediaId: values.banner?.id ?? null,
    isVisible: values.isVisible,
    isFeatured: values.isFeatured,
  };
}

/** The parent choice, once the tree is loaded. */
function ParentField({ editedId }: { editedId: string | null }): JSX.Element {
  const tree = useCategoryTree();
  if (tree.isPending) {
    return (
      <div role="status" aria-label="Loading the categories" className="flex flex-col gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }
  if (tree.isError) {
    return (
      <LoadErrorState
        subject="the categories"
        error={tree.error}
        onRetry={() => void tree.refetch()}
      />
    );
  }
  return (
    <SelectField<CategoryValues>
      name="parentId"
      label="Parent"
      hint="Categories nest up to three levels. A category cannot go under itself or its own subcategories."
      emptyLabel="None (a top-level category)"
      options={parentOptions(tree.data, editedId)}
    />
  );
}

type CategoryFormProps = { mode: 'create' } | { mode: 'edit'; category: AdminCategory };

/**
 * Create a category, or change one (kyp/adminpanel/screens.md, category form). The slug follows the name
 * until it is edited; a slug another category uses shows on the slug field.
 */
export function CategoryForm(props: CategoryFormProps): JSX.Element {
  const router = useRouter();
  const loaded = props.mode === 'edit' ? props.category : null;
  const form = useAppForm(CategoryFormSchema, loaded === null ? EMPTY : valuesOf(loaded));
  // The version this form started from: a newer one saved by someone else makes the save stale.
  const [base, setBase] = useState(
    loaded === null ? null : { updatedAt: loaded.updatedAt, parentId: loaded.parentId },
  );
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const fetchLatest = useFetchLatestCategory();

  async function save(values: CategoryOutput): Promise<CategoryValues | undefined> {
    if (loaded === null || base === null) {
      const created = await create
        .mutateAsync({ ...sharedFields(values), parentId: values.parentId })
        .catch((error: unknown) => {
          throw conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
        });
      router.push(routes.category(created.id));
      return undefined;
    }
    const saved = await update
      .mutateAsync({
        categoryId: loaded.id,
        body: {
          ...sharedFields(values),
          // Only a new parent is sent: it moves the category to the end of that parent's list.
          ...(values.parentId === base.parentId ? {} : { parentId: values.parentId }),
          updatedAt: base.updatedAt,
        },
      })
      .catch((error: unknown) => {
        throw conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
      });
    setBase({ updatedAt: saved.updatedAt, parentId: saved.parentId });
    return valuesOf(saved);
  }

  return (
    <AppForm
      form={form}
      label={loaded === null ? 'New category' : 'Category'}
      onSave={save}
      saveLabel={loaded === null ? 'Create category' : 'Save'}
      savedMessage={
        loaded === null ? 'Category created' : savedMessageFor('Category saved', loaded.isVisible)
      }
      fieldLabels={FIELD_LABELS}
      onCancel={() => {
        router.push(routes.categories());
      }}
      onReloadLatest={
        loaded === null
          ? undefined
          : async () => {
              const latest = await fetchLatest(loaded.id);
              setBase({ updatedAt: latest.updatedAt, parentId: latest.parentId });
              form.reset(valuesOf(latest));
            }
      }
    >
      <FormSection title="Details">
        <TextField<CategoryValues> name="name" label="Name" required autoComplete="off" />
        <SlugField<CategoryValues>
          name="slug"
          label="Slug"
          required
          sourceName="name"
          prefix="/category/"
          hint="The end of the category's address on the website."
          isPublished={loaded?.isVisible === true}
        />
        <ParentField editedId={loaded?.id ?? null} />
        <RichTextField<CategoryValues>
          name="descriptionHtml"
          label="Description"
          hint="Shown at the top of the category page."
        />
      </FormSection>
      <FormSection title="Images">
        <MediaFormField<CategoryValues>
          name="icon"
          label="Icon"
          kind="IMAGE"
          hint="A square image, shown beside the category name."
        />
        <MediaFormField<CategoryValues>
          name="banner"
          label="Banner"
          kind="IMAGE"
          hint="A wide image for the top of the category page."
        />
      </FormSection>
      <FormSection title="On the website">
        <CheckboxField<CategoryValues>
          name="isVisible"
          label="Shown on the website"
          hint="A hidden category keeps its games, but the website does not list it."
        />
        <CheckboxField<CategoryValues>
          name="isFeatured"
          label="Featured"
          hint="The home page lists featured categories."
        />
      </FormSection>
    </AppForm>
  );
}
