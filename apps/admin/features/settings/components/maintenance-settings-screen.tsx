'use client';

import { useRef, useState, type JSX } from 'react';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import {
  AppForm,
  FormSection,
  NumberField,
  SaveCancelledError,
  SwitchField,
  TextareaField,
  useAppForm,
} from '@/components/form';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useFetchLatestMaintenanceSettings,
  useMaintenanceSettings,
  useSaveMaintenanceSettings,
} from '../api/settings.queries';
import {
  MAINTENANCE_CONFIRMATION,
  MESSAGE_MAX,
  MaintenanceFormSchema,
  maintenanceSettingsOf,
  maintenanceValuesOf,
  turnsMaintenanceOn,
  type MaintenanceSettingsGroup,
  type MaintenanceValues,
} from '../lib/maintenance-settings';
import { settingsBody, withFormFieldNames } from '../lib/player-settings';

import { GroupBody } from './settings-group-body';
import { SettingsPage } from './settings-page';

const FIELD_LABELS = {
  isEnabled: 'Maintenance mode on',
  message: 'Message for visitors',
  retryAfterMinutes: 'Ask visitors to come back after (minutes)',
};

/** What the website does now, from the saved group. */
function MaintenanceState({ isEnabled }: { isEnabled: boolean }): JSX.Element {
  return (
    <section
      aria-labelledby="maintenance-state"
      className="flex flex-col gap-2 rounded-lg border border-line bg-surf p-4"
    >
      <h2 id="maintenance-state" className="text-title-small">
        Where the website stands
      </h2>
      <p className="text-body-sm">
        {isEnabled
          ? 'The website is in maintenance mode: every visitor sees the message below. The admin panel keeps working.'
          : 'The website is open to visitors.'}
      </p>
    </section>
  );
}

/** Asks before a save that turns maintenance mode on; resolves with the answer. */
type TurnOnQuestion = { answer: (confirmed: boolean) => void };

/** The `maintenance` group's form, from the version it loaded. */
function MaintenanceForm({ loaded }: { loaded: MaintenanceSettingsGroup }): JSX.Element {
  const form = useAppForm(MaintenanceFormSchema, maintenanceValuesOf(loaded.values));
  // The version the form started from, then each saved one: the next save sends its `updatedAt`.
  const [current, setCurrent] = useState(loaded);
  const [question, setQuestion] = useState<TurnOnQuestion | null>(null);
  const confirmed = useRef(false);
  const save = useSaveMaintenanceSettings();
  const fetchLatest = useFetchLatestMaintenanceSettings();

  function askToTurnOn(): Promise<boolean> {
    confirmed.current = false;
    return new Promise((resolve) => {
      setQuestion({ answer: resolve });
    });
  }

  return (
    <>
      <AppForm
        form={form}
        label="Maintenance mode"
        saveLabel="Save"
        savedMessage={`Maintenance settings saved. ${WEBSITE_UPDATE_NOTE}`}
        fieldLabels={FIELD_LABELS}
        onSave={async (values) => {
          if (turnsMaintenanceOn(current.values, values) && !(await askToTurnOn())) {
            throw new SaveCancelledError();
          }
          const saved = await save
            .mutateAsync(settingsBody(maintenanceSettingsOf(values), current.updatedAt))
            .catch((error: unknown) => {
              throw withFormFieldNames(error, { retryAfterSeconds: 'retryAfterMinutes' });
            });
          setCurrent(saved);
          return maintenanceValuesOf(saved.values);
        }}
        onReloadLatest={async () => {
          const latest = await fetchLatest();
          setCurrent(latest);
          form.reset(maintenanceValuesOf(latest.values));
        }}
      >
        <FormSection
          title="Maintenance mode"
          description="While it is on, every page of the website shows the message instead of its content and tells search engines to come back later."
        >
          <SwitchField<MaintenanceValues>
            name="isEnabled"
            label="Maintenance mode on"
            hint="Turning it on asks you to type a word to confirm. A Maintenance mode chip shows in the top bar while it is on."
          />
          <TextareaField<MaintenanceValues>
            name="message"
            label="Message for visitors"
            rows={3}
            hint={`Up to ${String(MESSAGE_MAX)} characters, as plain text.`}
          />
          <NumberField<MaintenanceValues>
            name="retryAfterMinutes"
            label="Ask visitors to come back after (minutes)"
            required
            min={1}
            max={1_440}
            step={1}
            hint="From 1 to 1,440 (a day). Sent to browsers and search engines as the time to try again."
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
        title="Turn maintenance mode on?"
        description="Every visitor will see the maintenance message instead of the website until you turn it off."
        confirmLabel="Turn maintenance mode on"
        tone="danger"
        typedConfirmation={MAINTENANCE_CONFIRMATION}
        onConfirm={() => {
          confirmed.current = true;
          question?.answer(true);
        }}
      />
    </>
  );
}

/** `/system/settings/maintenance` (P7-AD-07). */
export function MaintenanceSettingsScreen(): JSX.Element {
  // A save or a reload puts the group in the cache, so the state above the form follows it.
  const query = useMaintenanceSettings();
  return (
    <SettingsPage current="maintenance">
      <GroupBody
        query={query}
        subject="the maintenance settings"
        fields={3}
        render={(loaded) => (
          <>
            <MaintenanceState isEnabled={loaded.values.isEnabled} />
            <MaintenanceForm loaded={loaded} />
          </>
        )}
      />
    </SettingsPage>
  );
}
