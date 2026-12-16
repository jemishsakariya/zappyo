'use client';

import { adsTxtProblems, type AdminAdsTxt } from '@zappyo/validation';
import { ExternalLink, Plus } from 'lucide-react';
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

import { useAdsTxt, useFetchLatestAdsTxt, useSaveAdsTxt } from '../api/ads.queries';
import {
  adsTxtBodyOf,
  AdsTxtFormSchema,
  adsTxtValuesOf,
  isEmptyAdsTxt,
  missingLines,
  withLine,
  type AdsTxtValues,
} from '../lib/ads-txt-form';

/** Each broken line with its number, following what is typed. */
function LineProblems(): JSX.Element | null {
  const { control } = useFormContext<AdsTxtValues>();
  const content = useWatch({ control, name: 'content' });
  const problems = adsTxtProblems(content);
  if (problems.length === 0) {
    return null;
  }
  return (
    <div className="rounded-md border border-danger p-3">
      <p className="text-body-sm font-semibold text-danger" id="ads-txt-problems-title">
        {problems.length === 1
          ? 'One line needs fixing'
          : `${String(problems.length)} lines need fixing`}
      </p>
      <ul
        className="mt-1 flex list-disc flex-col gap-1 ps-5 text-body-sm"
        aria-labelledby="ads-txt-problems-title"
        data-testid="ads-txt-problems"
      >
        {problems.map((problem) => (
          <li key={problem.line}>
            Line {problem.line}: {problem.message}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The lines the enabled Google providers need, each with a button that adds it. */
function SuggestedLines({ suggested }: { suggested: readonly string[] }): JSX.Element {
  const { control, setValue } = useFormContext<AdsTxtValues>();
  const content = useWatch({ control, name: 'content' });
  if (suggested.length === 0) {
    return (
      <p className="text-body-sm text-mute">
        No lines to suggest: they appear here once a Google provider has its publisher id.
      </p>
    );
  }
  const missing = missingLines(content, suggested);
  return (
    <ul className="flex flex-col gap-2" aria-label="Suggested lines">
      {suggested.map((line) => {
        const isMissing = missing.includes(line);
        return (
          <li key={line} className="flex flex-wrap items-center gap-3">
            <code className="font-mono text-meta">{line}</code>
            {isMissing ? (
              <Button
                size="sm"
                onClick={() => {
                  setValue('content', withLine(content, line), {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                }}
              >
                <Plus aria-hidden="true" />
                Add this line
              </Button>
            ) : (
              <span className="text-meta text-mute">Already in the file</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Asks before a save that leaves ads.txt empty; resolves with the answer. */
type EmptyQuestion = { answer: (confirmed: boolean) => void };

function AdsTxtForm({ loaded }: { loaded: AdminAdsTxt }): JSX.Element {
  const form = useAppForm(AdsTxtFormSchema, adsTxtValuesOf(loaded));
  // The version the form started from, then each saved one: the next save sends its `updatedAt`.
  const [current, setCurrent] = useState(loaded);
  const [question, setQuestion] = useState<EmptyQuestion | null>(null);
  const confirmed = useRef(false);
  const save = useSaveAdsTxt();
  const fetchLatest = useFetchLatestAdsTxt();
  const { webOrigin } = usePanelConfig();

  function askToEmpty(): Promise<boolean> {
    confirmed.current = false;
    return new Promise((resolve) => {
      setQuestion({ answer: resolve });
    });
  }

  return (
    <>
      <AppForm
        form={form}
        label="ads.txt"
        saveLabel="Save"
        savedMessage={`ads.txt saved. ${WEBSITE_UPDATE_NOTE}`}
        fieldLabels={{ content: 'Contents of ads.txt' }}
        onSave={async (values) => {
          if (isEmptyAdsTxt(values.content) && !(await askToEmpty())) {
            throw new SaveCancelledError();
          }
          const saved = await save.mutateAsync(adsTxtBodyOf(values, current));
          setCurrent(saved);
          return adsTxtValuesOf(saved);
        }}
        onReloadLatest={async () => {
          const latest = await fetchLatest();
          setCurrent(latest);
          form.reset(adsTxtValuesOf(latest));
        }}
      >
        <FormSection
          title="Contents"
          description="One line per seller: domain, account id, DIRECT or RESELLER, and an optional certification authority id. Lines starting with # are comments."
        >
          <TextareaField<AdsTxtValues>
            name="content"
            label="Contents of ads.txt"
            rows={10}
            hint="Each line is checked as you type. Spaces at line ends are removed when it is saved."
          />
          <LineProblems />
        </FormSection>
        <FormSection
          title="Suggested lines"
          description="Google asks for these lines for the providers that are set up. Without them its ads may not run."
        >
          <SuggestedLines suggested={current.suggestedLines} />
        </FormSection>
      </AppForm>

      <section aria-labelledby="ads-txt-live" className="flex flex-col gap-3">
        <h2 id="ads-txt-live" className="text-h3 font-semibold">
          What is live now
        </h2>
        {current.content === '' ? (
          <p className="text-body-sm text-mute" data-testid="ads-txt-live">
            The live file is empty.
          </p>
        ) : (
          <pre
            className="overflow-x-auto rounded-md border border-line bg-surf2 p-4 text-meta"
            data-testid="ads-txt-live"
          >
            {current.content}
          </pre>
        )}
        <p className="text-body-sm">
          <a
            href={`${webOrigin}/ads.txt`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-acc underline underline-offset-2"
          >
            Open the public ads.txt
            <ExternalLink aria-hidden="true" className="size-4" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </p>
      </section>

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
        title="Save an empty ads.txt?"
        description="Ad providers read ads.txt to check who may sell the site’s ad space. With no lines in it, their ads may stop."
        confirmLabel="Save an empty file"
        tone="danger"
        onConfirm={() => {
          confirmed.current = true;
          question?.answer(true);
        }}
      />
    </>
  );
}

/** `/ads/ads-txt` (P5-AD-08): the ads.txt editor with line checks and Google’s lines; behind `ads.manage`. */
export function AdsTxtScreen(): JSX.Element {
  const query = useAdsTxt();
  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading ads.txt">
        <FormSkeleton fields={2} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="ads.txt"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  } else {
    body = <AdsTxtForm loaded={query.data} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="ads.txt"
        description="The public list of who may sell ads on the site. Ad providers check it before their ads run."
      />
      {body}
    </div>
  );
}
