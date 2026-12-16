'use client';

import {
  INTERSTITIAL_MAX_PER_SESSION_LIMIT,
  INTERSTITIAL_MIN_GAP_SECONDS,
  type AdminAdsSettings,
} from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { AppForm, FormSection, NumberField, SwitchField, useAppForm } from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useAdsSettings, useFetchLatestAdsSettings, useSaveAdsSettings } from '../api/ads.queries';
import {
  adRulesBodyOf,
  AdRulesFormSchema,
  adRulesValuesOf,
  gapText,
  type AdRulesValues,
} from '../lib/ad-rules-form';

const FIELD_LABELS: Record<keyof AdRulesValues, string> = {
  testMode: 'Test mode',
  interstitialMinSeconds: 'Shortest gap between interstitials',
  interstitialMaxPerSession: 'Most interstitials in one visit',
  preGameAdsEnabled: 'Ad before a game starts',
  midGameAdsEnabled: 'Ads at the game’s own breaks',
};

/** "That is 3 minutes." under the gap, following what is typed. */
function GapInWords(): JSX.Element | null {
  const { control } = useFormContext<AdRulesValues>();
  const seconds = useWatch({ control, name: 'interstitialMinSeconds' });
  if (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds <= 0) {
    return null;
  }
  return (
    <p className="text-meta text-mute" data-testid="gap-in-words">
      That is {gapText(seconds)}.
    </p>
  );
}

function AdRulesForm({ loaded }: { loaded: AdminAdsSettings }): JSX.Element {
  const form = useAppForm(AdRulesFormSchema, adRulesValuesOf(loaded));
  // The version the form started from, then each saved one: the next save sends its `updatedAt`.
  const [current, setCurrent] = useState(loaded);
  const save = useSaveAdsSettings();
  const fetchLatest = useFetchLatestAdsSettings();

  return (
    <AppForm
      form={form}
      label="Ad rules"
      saveLabel="Save"
      savedMessage={`Ad rules saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={FIELD_LABELS}
      onSave={async (values) => {
        const saved = await save.mutateAsync(adRulesBodyOf(values, current));
        setCurrent(saved);
        return adRulesValuesOf(saved);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setCurrent(latest);
        form.reset(adRulesValuesOf(latest));
      }}
    >
      <FormSection
        title="Test mode"
        description="For checking the site before real ads run, or while a provider is waiting for approval."
      >
        <SwitchField<AdRulesValues>
          name="testMode"
          label="Test mode"
          hint="Every ad space and ad break shows a labelled test ad instead of a real one. Nothing is earned and no provider is asked. Every admin sees a Test mode chip at the top while it is on."
        />
      </FormSection>

      <FormSection
        title="Ads in games"
        description="Interstitials (full-screen ads between levels) and rewarded ads the player chooses to watch. Rewarded ads are never limited by these rules: the player asks for them."
      >
        <SwitchField<AdRulesValues>
          name="midGameAdsEnabled"
          label="Ads at the game’s own breaks"
          hint="Games that ask for an ad between levels, or offer a reward for watching one, may show it."
        />
        <SwitchField<AdRulesValues>
          name="preGameAdsEnabled"
          label="Ad before a game starts"
          hint="An interstitial after Play and before the game loads. Off by default: it makes the first play slower."
        />
      </FormSection>

      <FormSection
        title="How often"
        description="Limits that keep interstitials from spoiling play. A game cannot change them."
      >
        <div className="flex flex-col gap-1">
          <NumberField<AdRulesValues>
            name="interstitialMinSeconds"
            label="Shortest gap between interstitials"
            required
            min={INTERSTITIAL_MIN_GAP_SECONDS}
            max={86_400}
            step={1}
            hint={`In seconds, at least ${String(INTERSTITIAL_MIN_GAP_SECONDS)}. 180 seconds (3 minutes) is a good start.`}
          />
          <GapInWords />
        </div>
        <NumberField<AdRulesValues>
          name="interstitialMaxPerSession"
          label="Most interstitials in one visit"
          required
          min={1}
          max={INTERSTITIAL_MAX_PER_SESSION_LIMIT}
          step={1}
          hint={`From 1 to ${String(INTERSTITIAL_MAX_PER_SESSION_LIMIT)}. After that the visit has no more interstitials.`}
        />
      </FormSection>
    </AppForm>
  );
}

/** `/ads/settings` (P5-AD-06): test mode, the ads in games and how often they show; behind `ads.manage`. */
export function AdRulesScreen(): JSX.Element {
  const query = useAdsSettings();
  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the ad rules">
        <FormSkeleton fields={5} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the ad rules"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  } else {
    body = <AdRulesForm loaded={query.data} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Ad rules"
        description="The rules every game and page follows. The emergency switch that turns every ad off is on the Advertising overview."
      />
      {body}
    </div>
  );
}
