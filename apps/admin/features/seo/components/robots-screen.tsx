'use client';

import { formatDate } from '@zappyo/utilities';
import type { AdminSeoSettings } from '@zappyo/validation';
import { RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type JSX } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import { Button } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import {
  AppForm,
  FormSection,
  SaveCancelledError,
  TextareaField,
  useAppForm,
} from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { usePanelConfig } from '@/components/providers/panel-config';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import {
  useFetchLatestSeoSettings,
  useSaveSeoSettings,
  useSeoSettings,
  useSitemapStatus,
} from '../api/seo.queries';
import {
  blocksWholeSite,
  robotsBodyOf,
  RobotsFormSchema,
  robotsPreview,
  robotsValuesOf,
  SITEMAP_TYPE_LABELS,
  typedPaths,
  type RobotsValues,
} from '../lib/robots';

const BLOCK_CONFIRMATION = 'BLOCK';

/** The final file, following what is typed. */
function RobotsPreview({ origin }: { origin: string }): JSX.Element {
  const { control } = useFormContext<RobotsValues>();
  const rules = useWatch({ control, name: 'rules' });
  return (
    <figure className="flex flex-col gap-2" aria-label="robots.txt preview">
      <figcaption className="text-meta font-semibold text-mute">
        robots.txt as the website serves it in production
      </figcaption>
      <pre
        className="overflow-x-auto rounded-md border border-line bg-surf2 p-4 text-meta"
        data-testid="robots-preview"
      >
        {robotsPreview(typedPaths(rules), origin)}
      </pre>
      <p className="text-meta text-mute">
        Every other environment disallows the whole site, so test sites never show in search.
      </p>
    </figure>
  );
}

/** Asks before a save that keeps search engines away from every page; resolves with the answer. */
type BlockQuestion = { answer: (confirmed: boolean) => void };

function RobotsForm({ loaded }: { loaded: AdminSeoSettings }): JSX.Element {
  const form = useAppForm(RobotsFormSchema, robotsValuesOf(loaded));
  // The version the form started from, then each saved one: the next save sends its `updatedAt`.
  const [current, setCurrent] = useState(loaded);
  const [question, setQuestion] = useState<BlockQuestion | null>(null);
  const save = useSaveSeoSettings();
  const fetchLatest = useFetchLatestSeoSettings();
  const { webOrigin } = usePanelConfig();
  const confirmed = useRef(false);

  function askToBlock(): Promise<boolean> {
    confirmed.current = false;
    return new Promise((resolve) => {
      setQuestion({ answer: resolve });
    });
  }

  return (
    <>
      <AppForm
        form={form}
        label="Robots rules"
        saveLabel="Save"
        savedMessage={`Robots rules saved. ${WEBSITE_UPDATE_NOTE}`}
        fieldLabels={{ rules: 'Your own rules' }}
        onSave={async ({ rules }) => {
          const newlyBlocking =
            blocksWholeSite(rules) && !blocksWholeSite(current.values.robotsDisallowedPaths);
          if (newlyBlocking && !(await askToBlock())) {
            throw new SaveCancelledError();
          }
          const saved = await save.mutateAsync(robotsBodyOf(rules, current));
          setCurrent(saved);
          return robotsValuesOf(saved);
        }}
        onReloadLatest={async () => {
          const latest = await fetchLatest();
          setCurrent(latest);
          form.reset(robotsValuesOf(latest));
        }}
      >
        <FormSection
          title="Robots rules"
          description="robots.txt tells search engines which paths not to read. The private and account pages are always left out; add your own paths here."
        >
          <TextareaField<RobotsValues>
            name="rules"
            label="Your own rules"
            rows={6}
            hint="One rule per line, such as Disallow: /old-section/. They apply to every search engine."
          />
          <RobotsPreview origin={current.values.canonicalOrigin ?? webOrigin} />
        </FormSection>
      </AppForm>
      <ConfirmDialog
        open={question !== null}
        onOpenChange={(open) => {
          if (!open && question !== null) {
            if (!confirmed.current) {
              question.answer(false);
            }
            setQuestion(null);
          }
        }}
        title="Block the whole site for search engines?"
        description="With this rule search engines stop reading every page, and the site drops out of search results within days."
        confirmLabel="Block the whole site"
        tone="danger"
        typedConfirmation={BLOCK_CONFIRMATION}
        onConfirm={() => {
          confirmed.current = true;
          question?.answer(true);
        }}
      />
    </>
  );
}

/** The rules that decide which pages may be listed, with where each is set. */
function IndexingRules({ loaded }: { loaded: AdminSeoSettings }): JSX.Element {
  const { categoryMinGamesToIndex, tagMinGamesToIndex } = loaded.values;
  return (
    <FormSection
      title="Indexing rules"
      description="Which pages search engines are asked to list. A page left out stays on the website."
    >
      <ul className="flex list-disc flex-col gap-1 ps-5 text-body-sm">
        <li>
          Category pages are listed from {categoryMinGamesToIndex} public{' '}
          {categoryMinGamesToIndex === 1 ? 'game' : 'games'}, tag pages from {tagMinGamesToIndex}{' '}
          public {tagMinGamesToIndex === 1 ? 'game' : 'games'}.
        </li>
        <li>Search results, favourites, recently played and account pages are never listed.</li>
        <li>
          A game, category, tag or collection marked “Not in search” in its SEO fields is never
          listed.
        </li>
      </ul>
      <p className="text-body-sm">
        <Link href={routes.seoSettings()} className="text-acc underline underline-offset-2">
          Change the minimum games in the SEO settings
        </Link>
      </p>
    </FormSection>
  );
}

/** Each sitemap with its URL count, files and latest change, read again on demand. */
function SitemapStatus(): JSX.Element {
  const query = useSitemapStatus();
  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the sitemap status">
        <FormSkeleton fields={3} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the sitemap status"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  } else {
    const total = query.data.sitemaps.reduce((sum, file) => sum + file.count, 0);
    body = (
      <>
        <table className="w-full text-body-sm">
          <caption className="sr-only">Sitemaps</caption>
          <thead>
            <tr className="text-start text-meta text-mute">
              <th scope="col" className="py-1 text-start font-semibold">
                Sitemap
              </th>
              <th scope="col" className="py-1 text-end font-semibold">
                Addresses
              </th>
              <th scope="col" className="py-1 text-end font-semibold">
                Files
              </th>
              <th scope="col" className="py-1 text-end font-semibold">
                Latest change
              </th>
            </tr>
          </thead>
          <tbody>
            {query.data.sitemaps.map((file) => (
              <tr key={file.type} className="border-t border-line">
                <th scope="row" className="py-2 text-start font-normal">
                  {SITEMAP_TYPE_LABELS[file.type]}
                </th>
                <td className="py-2 text-end tabular-nums">{file.count.toLocaleString('en-GB')}</td>
                <td className="py-2 text-end tabular-nums">{file.pages}</td>
                <td className="py-2 text-end">
                  {file.lastModified === null
                    ? '—'
                    : formatDate(file.lastModified, { locale: 'en-GB' })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-body-sm" data-testid="sitemap-total">
          {total.toLocaleString('en-GB')} {total === 1 ? 'address' : 'addresses'} in all.
        </p>
      </>
    );
  }
  return (
    <FormSection
      title="Sitemap"
      description="The website builds the sitemap from what is public and indexable now, and refreshes it after each publish, unpublish or address change, so it never needs a manual rebuild."
    >
      <div>
        {/* The visible text is the whole name: a different label fails WCAG 2.5.3 (label in name). */}
        <Button size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
          <RefreshCw aria-hidden="true" />
          {query.isFetching ? 'Checking…' : 'Check the sitemap again'}
        </Button>
      </div>
      {body}
    </FormSection>
  );
}

/** `/seo/robots` (P4-AD-05): the robots rules with a preview, the indexing rules and the sitemap status. */
export function RobotsScreen(): JSX.Element {
  const query = useSeoSettings();
  let main: JSX.Element;
  if (query.isPending) {
    main = (
      <LoadingRegion label="Loading the robots rules">
        <FormSkeleton fields={2} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    main = (
      <LoadErrorState
        subject="the robots rules"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  } else {
    main = (
      <>
        <RobotsForm loaded={query.data} />
        <IndexingRules loaded={query.data} />
      </>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Robots and sitemap"
        description="What search engines may read, which pages they are asked to list, and the sitemap that tells them about each page."
      />
      {main}
      <SitemapStatus />
    </div>
  );
}
