'use client';

import type { AdminSeoSettings, SeoTitleTemplateKey } from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import {
  AppForm,
  FormSection,
  MediaFormField,
  NumberField,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { usePanelConfig } from '@/components/providers/panel-config';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useFetchLatestSeoSettings, useSaveSeoSettings, useSeoSettings } from '../api/seo.queries';
import { DESCRIPTION_ADVISED_LENGTH } from '../lib/seo-fields';
import {
  SeoSettingsFormSchema,
  seoSettingsBody,
  seoSettingsValuesOf,
  templateExample,
  TITLE_TEMPLATES,
  withSeoSettingsFieldNames,
  type SeoSettingsValues,
} from '../lib/seo-settings';

import { SearchPreview } from './search-preview';

const FIELD_LABELS: Record<string, string> = {
  ...Object.fromEntries(
    TITLE_TEMPLATES.map(({ key, label }) => [`titleTemplates.${key}`, `${label} title`]),
  ),
  defaultDescription: 'Default meta description',
  defaultSocialImage: 'Default image when shared',
  canonicalOrigin: 'Canonical address of the website',
  googleSiteVerification: 'Google Search Console code',
  bingSiteVerification: 'Bing Webmaster Tools code',
  trustedLinkHosts: 'Trusted link hosts',
  categoryMinGamesToIndex: 'Fewest games for a category page in search',
  tagMinGamesToIndex: 'Fewest games for a tag page in search',
};

/** "Example: Car Racing | Zappyo" under a template box, following what is typed. */
function TemplateExample({
  templateKey,
  exampleTitle,
  site,
}: {
  templateKey: SeoTitleTemplateKey;
  exampleTitle: string;
  site: AdminSeoSettings['site'];
}): JSX.Element {
  const { control } = useFormContext<SeoSettingsValues>();
  const template = useWatch({ control, name: `titleTemplates.${templateKey}` });
  return (
    <p className="text-meta text-mute" data-testid={`template-example-${templateKey}`}>
      Example: {templateExample(template, exampleTitle, site)}
    </p>
  );
}

/** A game page in search results, with the templates and the default description as typed. */
function GamePagePreview({ site }: { site: AdminSeoSettings['site'] }): JSX.Element {
  const { control } = useFormContext<SeoSettingsValues>();
  const [template, description] = useWatch({
    control,
    name: ['titleTemplates.game', 'defaultDescription'],
  });
  const { webOrigin } = usePanelConfig();
  return (
    <SearchPreview
      label="A game page in search results"
      title={templateExample(template, 'Car Racing', site)}
      url={`${webOrigin}/games/car-racing`}
      description={description.trim() === '' ? site.tagline : description}
    />
  );
}

function SeoSettingsForm({ loaded }: { loaded: AdminSeoSettings }): JSX.Element {
  const form = useAppForm(SeoSettingsFormSchema, seoSettingsValuesOf(loaded));
  // The version the form started from, then each saved one: the next save sends its `updatedAt`.
  const [current, setCurrent] = useState(loaded);
  const save = useSaveSeoSettings();
  const fetchLatest = useFetchLatestSeoSettings();
  const { webOrigin } = usePanelConfig();
  const { site } = current;

  return (
    <AppForm
      form={form}
      label="SEO settings"
      saveLabel="Save"
      savedMessage={`SEO settings saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={FIELD_LABELS}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(seoSettingsBody(values, current))
          .catch((error: unknown) => {
            throw withSeoSettingsFieldNames(error);
          });
        setCurrent(saved);
        return seoSettingsValuesOf(saved);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setCurrent(latest);
        form.reset(seoSettingsValuesOf(latest));
      }}
    >
      <FormSection
        title="Page titles"
        description="Each kind of page fills its template: {title} is the page’s own title, {siteName} the site name and {tagline} the tagline. A page’s own meta title replaces the template."
      >
        <GamePagePreview site={site} />
        {TITLE_TEMPLATES.map(({ key, label, exampleTitle }) => (
          <div key={key} className="flex flex-col gap-1">
            <TextField<SeoSettingsValues>
              name={`titleTemplates.${key}`}
              label={`${label} title`}
              required
              autoComplete="off"
            />
            <TemplateExample templateKey={key} exampleTitle={exampleTitle} site={site} />
          </div>
        ))}
      </FormSection>

      <FormSection
        title="Defaults"
        description="What a page uses when it has no description or image of its own."
      >
        <TextareaField<SeoSettingsValues>
          name="defaultDescription"
          label="Default meta description"
          rows={3}
          recommendedLength={DESCRIPTION_ADVISED_LENGTH}
          hint={
            site.tagline === ''
              ? 'Left empty, pages without a description have none.'
              : `Left empty, the tagline is used: “${site.tagline}”`
          }
        />
        <MediaFormField<SeoSettingsValues>
          name="defaultSocialImage"
          label="Default image when shared"
          kind="IMAGE"
          hint="Shown when a shared page has no image of its own. 1200 × 630 pixels works best."
        />
      </FormSection>

      <FormSection
        title="Website address and verification"
        description="Only codes: the website writes the meta tags itself."
      >
        <TextField<SeoSettingsValues>
          name="canonicalOrigin"
          label="Canonical address of the website"
          type="url"
          autoComplete="off"
          placeholder="https://zappyo.games"
          hint={`Every canonical address starts with this. Left empty, the website’s own address is used (${webOrigin}).`}
        />
        <TextField<SeoSettingsValues>
          name="googleSiteVerification"
          label="Google Search Console code"
          autoComplete="off"
          hint="From the HTML tag method: paste only the value of content."
        />
        <TextField<SeoSettingsValues>
          name="bingSiteVerification"
          label="Bing Webmaster Tools code"
          autoComplete="off"
          hint="From the HTML meta tag method: paste only the value of content."
        />
      </FormSection>

      <FormSection
        title="Links in content"
        description="Links in descriptions, pages and posts to other sites tell search engines not to follow them, except to these hosts and their subdomains."
      >
        <TextareaField<SeoSettingsValues>
          name="trustedLinkHosts"
          label="Trusted link hosts"
          rows={4}
          hint="One host per line, such as partner.example. The change applies to content saved afterwards."
        />
      </FormSection>

      <FormSection
        title="Indexing rules"
        description="Pages with too few games ask search engines not to list them, so thin pages do not count against the site."
      >
        <NumberField<SeoSettingsValues>
          name="categoryMinGamesToIndex"
          label="Fewest games for a category page in search"
          required
          min={0}
          max={1_000}
          step={1}
          hint="From 0 to 1,000 public games. 0 lists every category page."
        />
        <NumberField<SeoSettingsValues>
          name="tagMinGamesToIndex"
          label="Fewest games for a tag page in search"
          required
          min={0}
          max={1_000}
          step={1}
          hint="From 0 to 1,000 public games. 0 lists every tag page."
        />
      </FormSection>
    </AppForm>
  );
}

/** `/seo/settings` (P4-AD-03): the site-wide SEO values, behind `seo.manage`. */
export function SeoSettingsScreen(): JSX.Element {
  const query = useSeoSettings();
  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the SEO settings">
        <FormSkeleton fields={6} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the SEO settings"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  } else {
    body = <SeoSettingsForm loaded={query.data} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="SEO settings"
        description="How every page shows in search results and when it is shared. Each page can change its own values in its SEO fields."
      />
      {body}
    </div>
  );
}
