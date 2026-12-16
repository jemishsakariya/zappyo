'use client';

import type { AdminPage } from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import type { JSX, ReactNode } from 'react';

import {
  AppForm,
  CheckboxField,
  conflictAsFieldError,
  FormSection,
  SlugField,
  TextField,
  useAppForm,
} from '@/components/form';
import { RichTextField } from '@/components/rich-text';
import { savedMessageFor } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import { useCreatePage, useFetchLatestPage, useUpdatePage } from '../api/pages.queries';
import {
  EMPTY_PAGE,
  PAGE_FIELD_LABELS,
  PageFormSchema,
  pageFieldsOf,
  pageValuesOf,
  type PageOutput,
  type PageValues,
} from '../lib/page-form';

/** "Save" changes a live page at once; otherwise the page stays a draft until it is published. */
function saveLabelOf(page: AdminPage | null): string {
  if (page === null) {
    return 'Create page';
  }
  return page.status === 'PUBLISHED' ? 'Save' : 'Save draft';
}

type PageFormProps =
  | { mode: 'create' }
  | {
      mode: 'edit';
      /** The page as last saved: its `updatedAt` is sent. */
      page: AdminPage;
      /** After a save, an action, or loading the latest version following a stale save. */
      onSaved: (page: AdminPage) => void;
      /** Shown to an SEO Manager without `pages.manage` (decision 0025 point 3). */
      readOnly?: boolean | undefined;
      /** Drawn under the form with whether it has unsaved changes: the Publishing card. */
      renderStatus?:
        ((hasUnsavedChanges: boolean, reload: () => Promise<void>) => ReactNode) | undefined;
    };

/**
 * Create a CMS page, or change it (P4-AD-09; kyp/adminpanel/screens.md, page editor): title, slug (follows
 * the title until edited), rich text with headings, images, links and tables, and the menus that may list
 * it. Every save keeps a revision. The status changes only through the Publishing card.
 */
export function PageForm(props: PageFormProps): JSX.Element {
  const router = useRouter();
  const loaded = props.mode === 'edit' ? props.page : null;
  const readOnly = props.mode === 'edit' && props.readOnly === true;
  const form = useAppForm(PageFormSchema, loaded === null ? EMPTY_PAGE : pageValuesOf(loaded));
  const create = useCreatePage();
  const update = useUpdatePage();
  const fetchLatest = useFetchLatestPage();

  async function save(values: PageOutput): Promise<PageValues | undefined> {
    if (props.mode === 'create') {
      const created = await create.mutateAsync(pageFieldsOf(values)).catch((error: unknown) => {
        throw conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
      });
      router.push(routes.page(created.id));
      return undefined;
    }
    const saved = await update
      .mutateAsync({
        pageId: props.page.id,
        body: {
          ...pageFieldsOf(values),
          ...(values.legalReviewDone ? { needsLegalReview: false as const } : {}),
          updatedAt: props.page.updatedAt,
        },
      })
      .catch((error: unknown) => {
        throw conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
      });
    props.onSaved(saved);
    return pageValuesOf(saved);
  }

  async function reloadLatest(): Promise<void> {
    if (props.mode === 'create') {
      return;
    }
    const latest = await fetchLatest(props.page.id);
    props.onSaved(latest);
    form.reset(pageValuesOf(latest));
  }

  const isPublished = loaded?.status === 'PUBLISHED';
  return (
    <>
      <AppForm
        form={form}
        label={loaded === null ? 'New page' : 'Page'}
        onSave={save}
        saveLabel={saveLabelOf(loaded)}
        savedMessage={loaded === null ? 'Page created' : savedMessageFor('Page saved', isPublished)}
        fieldLabels={PAGE_FIELD_LABELS}
        readOnly={readOnly}
        onCancel={() => {
          router.push(routes.pages());
        }}
        onReloadLatest={props.mode === 'create' ? undefined : reloadLatest}
      >
        <FormSection title="Page">
          <TextField<PageValues>
            name="title"
            label="Title"
            required
            readOnly={readOnly}
            autoComplete="off"
          />
          <SlugField<PageValues>
            name="slug"
            label="Slug"
            required
            readOnly={readOnly}
            sourceName="title"
            prefix="/"
            hint="The page's address on the website, such as /about-us."
            isPublished={isPublished}
          />
          <RichTextField<PageValues>
            name="contentHtml"
            label="Content"
            readOnly={readOnly}
            tables
            hint="Use Heading 2 for the main sections. The title is shown above the text."
          />
        </FormSection>
        <FormSection
          title="Menus"
          description="The header and footer menus may list the page while it is published."
        >
          <CheckboxField<PageValues>
            name="showInHeader"
            label="May be listed in the header menu"
            readOnly={readOnly}
          />
          <CheckboxField<PageValues>
            name="showInFooter"
            label="May be listed in the footer menu"
            readOnly={readOnly}
          />
        </FormSection>
        {loaded?.needsLegalReview === true ? (
          <FormSection title="Legal review">
            <CheckboxField<PageValues>
              name="legalReviewDone"
              label="A lawyer has checked this text"
              readOnly={readOnly}
              hint="Saving with this ticked removes the “Needs legal review” mark."
            />
          </FormSection>
        ) : null}
      </AppForm>
      {props.mode === 'edit' && props.renderStatus !== undefined
        ? props.renderStatus(form.formState.isDirty, reloadLatest)
        : null}
    </>
  );
}
