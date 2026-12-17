'use client';

import Link from 'next/link';
import { useState, type JSX } from 'react';

import {
  AppForm,
  FormSection,
  NumberField,
  SwitchField,
  TextField,
  useAppForm,
} from '@/components/form';
import { useCan } from '@/hooks/use-can';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import {
  useAnalyticsSettings,
  useFetchLatestAnalyticsSettings,
  useSaveAnalyticsSettings,
} from '../api/settings.queries';
import {
  AnalyticsFormSchema,
  analyticsSettingsValuesOf,
  type AnalyticsSettingsGroup,
  type AnalyticsSettingsValues,
} from '../lib/analytics-settings';
import { settingsBody, withFormFieldNames } from '../lib/player-settings';

import { GroupBody } from './settings-group-body';
import { SettingsPage } from './settings-page';

const FIELD_LABELS = {
  isCollecting: 'Count visits and game loads',
  rawEventRetentionDays: 'Keep raw events for (days)',
  trendingWindowDays: 'Trending window (days)',
  trendingHalfLifeDays: 'Trending half-life (days)',
  popularWindowDays: 'Popular window (days)',
  minimumVisitors: 'Fewest visitors to be ranked',
  hotBadgeTopCount: 'Games with the Hot badge',
  topBadgeTopCount: 'Games with the Top badge',
  googleAnalyticsMeasurementId: 'Google Analytics measurement id',
};

/** The `analytics` group's form, from the version it loaded. */
function AnalyticsSettingsForm({ loaded }: { loaded: AnalyticsSettingsGroup }): JSX.Element {
  const form = useAppForm(AnalyticsFormSchema, analyticsSettingsValuesOf(loaded.values));
  const [updatedAt, setUpdatedAt] = useState(loaded.updatedAt);
  const save = useSaveAnalyticsSettings();
  const fetchLatest = useFetchLatestAnalyticsSettings();
  return (
    <AppForm
      form={form}
      label="Analytics settings"
      saveLabel="Save"
      savedMessage={`Analytics settings saved. ${WEBSITE_UPDATE_NOTE}`}
      fieldLabels={FIELD_LABELS}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(settingsBody(values, updatedAt))
          .catch((error: unknown) => {
            throw withFormFieldNames(error);
          });
        setUpdatedAt(saved.updatedAt);
        return analyticsSettingsValuesOf(saved.values);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setUpdatedAt(latest.updatedAt);
        form.reset(analyticsSettingsValuesOf(latest.values));
      }}
    >
      <FormSection
        title="Zappyo analytics"
        description="Our own counts of page views, game loads and sessions, without cookies or IP addresses."
      >
        <SwitchField<AnalyticsSettingsValues>
          name="isCollecting"
          label="Count visits and game loads"
          hint="Off: the website sends nothing and the reports stop growing. Rankings keep the last numbers."
        />
        <NumberField<AnalyticsSettingsValues>
          name="rawEventRetentionDays"
          label="Keep raw events for (days)"
          required
          min={7}
          max={730}
          step={1}
          hint="From 7 to 730. The daily totals are kept; the single events are deleted after this."
        />
      </FormSection>
      <FormSection
        title="Rankings and badges"
        description="How the website picks trending and popular games and gives the Hot and Top badges."
      >
        <NumberField<AnalyticsSettingsValues>
          name="trendingWindowDays"
          label="Trending window (days)"
          required
          min={1}
          max={30}
          step={1}
          hint="From 1 to 30. Trending looks at this many recent days."
        />
        <NumberField<AnalyticsSettingsValues>
          name="trendingHalfLifeDays"
          label="Trending half-life (days)"
          required
          min={1}
          max={30}
          step={1}
          hint="From 1 to 30, and not longer than the window. A day counts half after this many days."
        />
        <NumberField<AnalyticsSettingsValues>
          name="popularWindowDays"
          label="Popular window (days)"
          required
          min={1}
          max={365}
          step={1}
          hint="From 1 to 365. Popular looks at this many recent days."
        />
        <NumberField<AnalyticsSettingsValues>
          name="minimumVisitors"
          label="Fewest visitors to be ranked"
          required
          min={0}
          max={100_000}
          step={1}
          hint="From 0 to 100,000 estimated visitors in the window."
        />
        <NumberField<AnalyticsSettingsValues>
          name="hotBadgeTopCount"
          label="Games with the Hot badge"
          required
          min={0}
          max={100}
          step={1}
          hint="From 0 to 100: the top trending games. 0: no Hot badge."
        />
        <NumberField<AnalyticsSettingsValues>
          name="topBadgeTopCount"
          label="Games with the Top badge"
          required
          min={0}
          max={100}
          step={1}
          hint="From 0 to 100: the most popular games. 0: no Top badge."
        />
      </FormSection>
      <FormSection
        title="Google Analytics"
        description="Optional. It loads on the website only for visitors who accept analytics cookies."
      >
        <TextField<AnalyticsSettingsValues>
          name="googleAnalyticsMeasurementId"
          label="Google Analytics measurement id"
          autoComplete="off"
          placeholder="G-AB12CD34EF"
          hint="Empty: Google Analytics is not used."
        />
      </FormSection>
    </AppForm>
  );
}

/** `/system/settings/analytics` (P7-AD-07; decision 0030 section 4). */
export function AnalyticsSettingsScreen(): JSX.Element {
  const query = useAnalyticsSettings();
  const mayViewReports = useCan('analytics.view');
  return (
    <SettingsPage current="analytics">
      <GroupBody
        query={query}
        subject="the analytics settings"
        fields={6}
        render={(loaded) => <AnalyticsSettingsForm loaded={loaded} />}
      />
      {mayViewReports ? (
        <p className="text-body-sm">
          <Link href={routes.analytics()} className="text-acc underline underline-offset-2">
            Open the analytics reports
          </Link>
        </p>
      ) : null}
    </SettingsPage>
  );
}
