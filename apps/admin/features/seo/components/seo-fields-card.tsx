'use client';

import type { AdminSeoMetadata, SeoMetadataTarget } from '@zappyo/validation';
import { Lock } from 'lucide-react';
import { useState, type JSX } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import {
  AppForm,
  CheckboxField,
  FormSection,
  MediaFormField,
  SwitchField,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { usePanelConfig } from '@/components/providers/panel-config';
import { useCan } from '@/hooks/use-can';
import { savedMessageFor } from '@/lib/public-site';

import { useFetchLatestSeoMetadata, useSaveSeoMetadata, useSeoMetadata } from '../api/seo.queries';
import {
  DESCRIPTION_ADVISED_LENGTH,
  searchPreviewOf,
  seoBodyOf,
  seoSavePermissions,
  seoValuesOf,
  SeoFieldsFormSchema,
  STRUCTURED_DATA_BY_TARGET,
  STRUCTURED_DATA_LABELS,
  TITLE_ADVISED_LENGTH,
  type SeoFieldsValues,
} from '../lib/seo-fields';

import { SearchPreview } from './search-preview';

const FIELD_LABELS = {
  metaTitle: 'Meta title',
  metaDescription: 'Meta description',
  canonicalPath: 'Canonical address',
  ogTitle: 'Title when shared',
  ogDescription: 'Description when shared',
  ogImage: 'Image when shared',
  socialImage: 'Social image',
  isIndexable: 'Search engines may list this page',
};

/** "Left empty, the page uses: …" under a text box. */
function defaultHint(text: string): string {
  return text === '' ? 'Left empty, the page has none.' : `Left empty, the page uses: “${text}”`;
}

/** The preview follows what is typed, with the page's defaults for the empty boxes. */
function LivePreview({ metadata }: { metadata: AdminSeoMetadata }): JSX.Element {
  const { control } = useFormContext<SeoFieldsValues>();
  const typed = useWatch({ control, name: ['metaTitle', 'metaDescription', 'canonicalPath'] });
  const { webOrigin } = usePanelConfig();
  const preview = searchPreviewOf(
    { metaTitle: typed[0], metaDescription: typed[1], canonicalPath: typed[2] },
    metadata.defaults,
  );
  return (
    <SearchPreview
      title={preview.title}
      url={`${webOrigin}${preview.path}`}
      description={preview.description}
    />
  );
}

type SeoFieldsFormProps = {
  target: SeoMetadataTarget;
  entityId: string;
  loaded: AdminSeoMetadata;
  readOnly: boolean;
  /** Whether the page is on the website now: the saved toast says the website follows. */
  isOnWebsite: boolean;
  onSaved: ((saved: AdminSeoMetadata) => void) | undefined;
};

function SeoFieldsForm({
  target,
  entityId,
  loaded,
  readOnly,
  isOnWebsite,
  onSaved,
}: SeoFieldsFormProps): JSX.Element {
  const form = useAppForm(SeoFieldsFormSchema, seoValuesOf(loaded));
  // The version the form started from, then each saved one: the next save sends its `updatedAt`.
  const [current, setCurrent] = useState(loaded);
  const save = useSaveSeoMetadata();
  const fetchLatest = useFetchLatestSeoMetadata();
  const offered = STRUCTURED_DATA_BY_TARGET[target];
  const defaults = current.defaults;

  return (
    <AppForm
      form={form}
      label="Search engines and sharing"
      saveLabel="Save SEO"
      savedMessage={savedMessageFor('SEO saved', isOnWebsite)}
      fieldLabels={FIELD_LABELS}
      readOnly={readOnly}
      onSave={async (values) => {
        const saved = await save.mutateAsync({
          target,
          entityId,
          body: seoBodyOf(target, values, current.updatedAt),
        });
        setCurrent(saved);
        onSaved?.(saved);
        return seoValuesOf(saved);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest(target, entityId);
        setCurrent(latest);
        form.reset(seoValuesOf(latest));
      }}
    >
      <FormSection
        title="Search engines and sharing"
        description="How this page shows in search results and when someone shares it. Leave a box empty to use the default."
      >
        <LivePreview metadata={current} />
        {current.warnings.length === 0 ? null : (
          <ul className="flex flex-col gap-1 text-body-sm text-warning" aria-label="SEO advice">
            {current.warnings.map((warning) => (
              <li key={warning.code}>{warning.message}</li>
            ))}
          </ul>
        )}
        <TextField<SeoFieldsValues>
          name="metaTitle"
          label="Meta title"
          readOnly={readOnly}
          autoComplete="off"
          recommendedLength={TITLE_ADVISED_LENGTH}
          hint={`${defaultHint(defaults.title)} The whole title: no template is added to it.`}
        />
        <TextareaField<SeoFieldsValues>
          name="metaDescription"
          label="Meta description"
          rows={3}
          readOnly={readOnly}
          recommendedLength={DESCRIPTION_ADVISED_LENGTH}
          hint={defaultHint(defaults.description)}
        />
        <TextField<SeoFieldsValues>
          name="canonicalPath"
          label="Canonical address"
          readOnly={readOnly}
          autoComplete="off"
          hint={`Only when another page is the main copy of this one. ${defaultHint(defaults.canonicalPath)}`}
        />
        {target === 'static-route' ? null : (
          <SwitchField<SeoFieldsValues>
            name="isIndexable"
            label="Search engines may list this page"
            readOnly={readOnly}
            hint="Off adds noindex: the page stays on the website but out of search results."
          />
        )}
      </FormSection>
      <FormSection
        title="When shared"
        description="What social sites and chat apps show when someone shares a link to this page."
      >
        <TextField<SeoFieldsValues>
          name="ogTitle"
          label="Title when shared"
          readOnly={readOnly}
          autoComplete="off"
          hint="Left empty, the page uses its meta title."
        />
        <TextareaField<SeoFieldsValues>
          name="ogDescription"
          label="Description when shared"
          rows={3}
          readOnly={readOnly}
          hint="Left empty, the page uses its meta description."
        />
        <MediaFormField<SeoFieldsValues>
          name="ogImage"
          label="Image when shared"
          kind="IMAGE"
          readOnly={readOnly}
          minSize={{ width: 1200, height: 630 }}
          hint={
            defaults.ogImageUrl === null
              ? 'Left empty, the page is shared without an image. 1200 × 630 is best.'
              : 'Left empty, the page’s own image (or the site’s default) is used. 1200 × 630 is best.'
          }
        />
        {target === 'game' ? (
          <MediaFormField<SeoFieldsValues>
            name="socialImage"
            label="Social image"
            kind="IMAGE"
            readOnly={readOnly}
            minSize={{ width: 1200, height: 630 }}
            hint="The game’s own sharing image. Without it, the featured image or the thumbnail is used."
          />
        ) : null}
      </FormSection>
      <FormSection
        title="Structured data"
        description="Extra details search engines can show with this page. Each one is added only where the page really shows it."
      >
        {offered.map((type) => (
          <CheckboxField<SeoFieldsValues>
            key={type}
            name={`structuredData.${type}`}
            label={`${STRUCTURED_DATA_LABELS[type]} (${type})`}
            readOnly={readOnly}
          />
        ))}
      </FormSection>
    </AppForm>
  );
}

type SeoFieldsCardProps = {
  /** The kind of page, as the SEO route names it. */
  target: SeoMetadataTarget;
  /** The item's id, or a fixed page's route key. */
  entityId: string;
  /** Read only even with the permission: a game in the bin. */
  readOnly?: boolean | undefined;
  /** Whether the page is on the website now (the saved toast). */
  isOnWebsite?: boolean | undefined;
  /** After a save: the host refreshes what shows the index switch (its list). */
  onSaved?: ((saved: AdminSeoMetadata) => void) | undefined;
};

/**
 * The SEO fields of one page, in any editor with one line (P4-AD-01; kyp/adminpanel/screens.md): meta
 * title and description with counters, canonical address, the sharing title, description and image (and a
 * game's social image), the page's index switch and its structured-data switches, with a search preview.
 * It is its own form and saves through the SEO route (decision 0025 point 2), with `seo.manage` or the
 * item's own edit permission; without either it says so and reads nothing.
 */
export function SeoFieldsCard({
  target,
  entityId,
  readOnly = false,
  isOnWebsite = false,
  onSaved,
}: SeoFieldsCardProps): JSX.Element {
  const mayEdit = useCan({ anyOf: seoSavePermissions(target) });
  const query = useSeoMetadata(target, entityId, mayEdit);
  if (!mayEdit) {
    return (
      <p className="flex items-center gap-2 rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm">
        <Lock aria-hidden="true" className="size-4 shrink-0 text-mute" />
        The SEO fields need the SEO permission or the right to edit this item.
      </p>
    );
  }
  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the SEO fields">
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    return (
      <LoadErrorState
        subject="the SEO fields"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  }
  return (
    <SeoFieldsForm
      target={target}
      entityId={entityId}
      loaded={query.data}
      readOnly={readOnly}
      isOnWebsite={isOnWebsite}
      onSaved={onSaved}
    />
  );
}
