'use client';

import { useId, useState, type FormEvent, type JSX } from 'react';

import { Button, errorId, Field, hintId, Input } from '@zappyo/ui';

import { AppForm, FormSection, TextareaField, TextField, useAppForm } from '@/components/form';
import { FormErrorBanner } from '@/components/form/form-error-banner';
import { PageHeader } from '@/components/layout/page-header';
import { useAdminSession } from '@/components/providers/session-provider';

import {
  useEmailSettings,
  useFetchLatestEmailSettings,
  useSaveEmailSettings,
  useSendTestEmail,
} from '../api/settings.queries';
import {
  EmailFormSchema,
  TestEmailFormSchema,
  emailValuesOf,
  type EmailSettingsGroup,
  type EmailValues,
} from '../lib/email-settings';
import { settingsBody, withFormFieldNames } from '../lib/player-settings';

import { SettingsNav } from './games-settings-screen';
import { GroupBody } from './settings-group-body';

const FIELD_LABELS = {
  senderName: 'Sender name',
  replyToAddress: 'Reply-To address',
  staffNotificationAddresses: 'Staff notification addresses',
};

/** The `email` group's form, from the version it loaded. */
function EmailForm({ loaded }: { loaded: EmailSettingsGroup }): JSX.Element {
  const form = useAppForm(EmailFormSchema, emailValuesOf(loaded.values));
  const [updatedAt, setUpdatedAt] = useState(loaded.updatedAt);
  const save = useSaveEmailSettings();
  const fetchLatest = useFetchLatestEmailSettings();
  return (
    <AppForm
      form={form}
      label="Email settings"
      saveLabel="Save"
      savedMessage="Email settings saved. The next email uses them."
      fieldLabels={FIELD_LABELS}
      onSave={async (values) => {
        const saved = await save
          .mutateAsync(settingsBody(values, updatedAt))
          .catch((error: unknown) => {
            throw withFormFieldNames(error);
          });
        setUpdatedAt(saved.updatedAt);
        return emailValuesOf(saved.values);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest();
        setUpdatedAt(latest.updatedAt);
        form.reset(emailValuesOf(latest.values));
      }}
    >
      <FormSection
        title="Sender"
        description="How every email from the website introduces itself. The sending address is set on the server."
      >
        <TextField<EmailValues>
          name="senderName"
          label="Sender name"
          required
          hint="Up to 60 characters. Shown as the From name, such as Zappyo."
        />
        <TextField<EmailValues>
          name="replyToAddress"
          label="Reply-To address"
          type="email"
          autoComplete="off"
          hint="Optional. Where replies go. Leave it empty and replies go to the sending address."
        />
      </FormSection>
      <FormSection
        title="Staff emails"
        description="New submissions, contact messages and game reports are announced by email to these addresses."
      >
        <TextareaField<EmailValues>
          name="staffNotificationAddresses"
          label="Staff notification addresses"
          rows={5}
          hint="One address per line, up to 10. Each gets its own email. Leave it empty to send none."
        />
      </FormSection>
    </AppForm>
  );
}

/**
 * "Send a test email" (P6-AD-10): queues one email made with the saved settings, to the address given or to
 * the admin's own. It is its own small form, so it works without a change to save.
 */
function TestEmailForm(): JSX.Element {
  const { admin } = useAdminSession();
  const id = useId();
  const [to, setTo] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const send = useSendTestEmail();

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const parsed = TestEmailFormSchema.safeParse({ to });
    if (!parsed.success) {
      setFieldError('Use an email address such as team@example.com, or leave it empty.');
      return;
    }
    setFieldError(undefined);
    setSentTo(null);
    const address = parsed.data.to;
    send.mutate(address === '' ? {} : { to: address }, {
      onSuccess: () => {
        setSentTo(address === '' ? admin.email : address);
      },
    });
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex max-w-2xl flex-col gap-3 rounded-lg border border-line bg-surf p-4"
    >
      <h2 id={`${id}-title`} className="text-title-small">
        Send a test email
      </h2>
      <p className="text-body-sm text-mute">
        Sends an email made with the saved settings. Save your changes first to try them.
      </p>
      {send.isError ? <FormErrorBanner error={send.error} /> : null}
      <form
        aria-label="Send a test email"
        noValidate
        onSubmit={submit}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <Field
          htmlFor={`${id}-to`}
          label="Send to"
          hint={`Leave it empty to send it to your own address, ${admin.email}.`}
          error={fieldError}
          className="flex-1"
        >
          <Input
            id={`${id}-to`}
            type="email"
            autoComplete="email"
            value={to}
            aria-invalid={fieldError === undefined ? undefined : true}
            aria-describedby={fieldError === undefined ? hintId(`${id}-to`) : errorId(`${id}-to`)}
            onChange={(event) => {
              setTo(event.currentTarget.value);
            }}
          />
        </Field>
        <Button type="submit" variant="soft" disabled={send.isPending}>
          {send.isPending ? 'Sending…' : 'Send a test email'}
        </Button>
      </form>
      <p role="status" className="text-body-sm text-success">
        {sentTo === null
          ? ''
          : `Test email queued for ${sentTo}. It usually arrives within a minute.`}
      </p>
    </section>
  );
}

/** `/system/settings/email` (P6-AD-10). */
export function EmailSettingsScreen(): JSX.Element {
  const query = useEmailSettings();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Settings for the whole website. Changes apply without a new release."
      />
      <SettingsNav current="email" />
      <GroupBody
        query={query}
        subject="the email settings"
        fields={3}
        render={(loaded) => <EmailForm loaded={loaded} />}
      />
      <TestEmailForm />
    </div>
  );
}
