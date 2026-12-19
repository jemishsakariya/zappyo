'use client';

import {
  CONSENT_TOOLS,
  type AdminConsentSettings,
  type ConsentTool,
  type WithoutConsent,
} from '@zappyo/validation';
import { useRef, useState, type JSX } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import {
  AppForm,
  FormSection,
  RadioField,
  SaveCancelledError,
  SwitchField,
  TextField,
  useAppForm,
  type RadioOption,
} from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useConsentSettings,
  useFetchLatestConsentSettings,
  useSaveConsentSettings,
} from '../api/ads.queries';
import { CONSENT_TOOL_LABELS } from '../lib/ad-labels';
import {
  consentBodyOf,
  ConsentFormSchema,
  consentValuesOf,
  type ConsentValues,
} from '../lib/consent-form';

const TOOL_HINTS: Record<ConsentTool, string> = {
  NONE: 'Provider ads that need consent follow the rule below until a Google-certified consent tool is chosen.',
  COOKIEBOT:
    'A Google-certified consent tool. Its banner asks visitors before analytics, error tracking and ads, with ads on or off. The banner’s text and look are set in your Cookiebot account.',
  STUB: 'Zappyo’s own banner for development and tests. It is not a Google-certified consent tool: never use it on the live site.',
};

const TOOL_OPTIONS: readonly RadioOption[] = CONSENT_TOOLS.map((tool) => ({
  value: tool,
  label: CONSENT_TOOL_LABELS[tool],
  hint: TOOL_HINTS[tool],
}));

const WITHOUT_CONSENT_OPTIONS: readonly RadioOption[] = [
  {
    value: 'NO_PROVIDER_ADS' satisfies WithoutConsent,
    label: 'Show no provider ads',
    hint: 'Only our own promotions show until the visitor agrees. The safest choice.',
  },
  {
    value: 'NON_PERSONALISED' satisfies WithoutConsent,
    label: 'Show non-personalised provider ads',
    hint: 'Provider ads that do not use the visitor’s data for targeting. They earn less.',
  },
];

const FIELD_LABELS: Record<keyof ConsentValues, string> = {
  requireConsent: 'Ask for consent',
  tool: 'Consent tool',
  toolId: 'Consent tool id',
  withoutConsent: 'Without consent',
};

/** The id of the tool, only when a tool is chosen: Cookiebot's Domain Group ID with Cookiebot. */
function ToolIdField(): JSX.Element | null {
  const { control } = useFormContext<ConsentValues>();
  const tool = useWatch({ control, name: 'tool' });
  if (tool === 'NONE') {
    return null;
  }
  if (tool === 'COOKIEBOT') {
    return (
      <TextField<ConsentValues>
        name="toolId"
        label="Cookiebot Domain Group ID"
        autoComplete="off"
        hint="In your Cookiebot account under Your scripts: the data-cbid value, like 12345678-90ab-cdef-1234-567890abcdef."
      />
    );
  }
  return (
    <TextField<ConsentValues>
      name="toolId"
      label="Consent tool id"
      autoComplete="off"
      hint="The tool’s public site id, if it has one. Letters, digits, - and _ only."
    />
  );
}

/** Asks before a save that stops asking visitors for consent; resolves with the answer. */
type StopQuestion = { answer: (confirmed: boolean) => void };

function ConsentForm({ loaded }: { loaded: AdminConsentSettings }): JSX.Element {
  const form = useAppForm(ConsentFormSchema, consentValuesOf(loaded));
  // The version the form started from, then each saved one: the next save sends its `updatedAt`.
  const [current, setCurrent] = useState(loaded);
  const [question, setQuestion] = useState<StopQuestion | null>(null);
  const confirmed = useRef(false);
  const save = useSaveConsentSettings();
  const fetchLatest = useFetchLatestConsentSettings();

  function askToStop(): Promise<boolean> {
    confirmed.current = false;
    return new Promise((resolve) => {
      setQuestion({ answer: resolve });
    });
  }

  return (
    <>
      <AppForm
        form={form}
        label="Consent"
        saveLabel="Save"
        savedMessage={`Consent settings saved. ${WEBSITE_UPDATE_NOTE}`}
        fieldLabels={FIELD_LABELS}
        onSave={async (values) => {
          const stopsAsking = current.requireConsent && !values.requireConsent;
          if (stopsAsking && !(await askToStop())) {
            throw new SaveCancelledError();
          }
          const saved = await save.mutateAsync(consentBodyOf(values, current));
          setCurrent(saved);
          return consentValuesOf(saved);
        }}
        onReloadLatest={async () => {
          const latest = await fetchLatest();
          setCurrent(latest);
          form.reset(consentValuesOf(latest));
        }}
      >
        <FormSection
          title="Asking for consent"
          description="Visitors in the EEA, the UK and Switzerland must agree before ads use their data. The tool decides by region where it can."
        >
          <SwitchField<ConsentValues>
            name="requireConsent"
            label="Ask for consent"
            hint="Ask before personalised ads and analytics. Leave this on unless a lawyer has said otherwise."
          />
        </FormSection>
        <FormSection
          title="Consent tool"
          description="Google requires a certified consent tool for its ads in those regions. Analytics and error tracking also wait for the visitor’s answer, so the tool runs with ads on or off."
        >
          <RadioField<ConsentValues> name="tool" label="Consent tool" options={TOOL_OPTIONS} />
          <ToolIdField />
        </FormSection>
        <FormSection
          title="Before the visitor agrees"
          description="What provider ads do while consent is needed and not given. Our own promotions always show."
        >
          <RadioField<ConsentValues>
            name="withoutConsent"
            label="Without consent"
            options={WITHOUT_CONSENT_OPTIONS}
          />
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
        title="Stop asking visitors for consent?"
        description="Ads and analytics would use visitors’ data without asking, which the law in the EEA, the UK and Switzerland does not allow. Only do this with legal advice."
        confirmLabel="Stop asking"
        tone="danger"
        onConfirm={() => {
          confirmed.current = true;
          question?.answer(true);
        }}
      />
    </>
  );
}

/** `/ads/consent` (P5-AD-09): the consent tool and what ads do without consent; behind `ads.manage`. */
export function AdConsentScreen(): JSX.Element {
  const query = useConsentSettings();
  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the consent settings">
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the consent settings"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  } else {
    body = <ConsentForm loaded={query.data} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Consent"
        description="How the website asks visitors before ads and analytics use their data."
      />
      {body}
    </div>
  );
}
