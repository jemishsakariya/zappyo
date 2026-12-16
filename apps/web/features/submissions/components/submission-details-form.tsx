'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRef, useState, type JSX, type ReactNode } from 'react';
import { useForm, type UseFormSetError } from 'react-hook-form';

import { SUPPORTED_DEVICES, type CreatedSubmission, type GameType } from '@zappyo/validation';
import { Button, Field, Input, Select, Textarea, errorId } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { BotCheck, type BotCheckControl } from '@/features/bot-check';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { fieldError, inputErrorProps } from '@/lib/field-props';
import { BOT_CHECK_PENDING_MESSAGE, fieldIssuesOf } from '@/lib/form-messages';
import { createSubmission } from '@/services/submissions.service';

import {
  EMPTY_SUBMISSION_FORM,
  submissionBody,
  SubmissionFormSchema,
  type SubmissionFormInput,
  type SubmissionFormValues,
} from '../lib/submission-form-schema';
import { DEVICE_NAMES, GAME_TYPE_NAMES } from '../lib/submission-labels';
import {
  changedTermsVersion,
  createSubmissionErrorMessage,
  GAME_TYPE_NOT_ALLOWED_MESSAGE,
  isGameTypeRefusal,
  TERMS_CHANGED_MESSAGE,
} from '../lib/submission-messages';

/** What the next step needs once the submission exists. */
export type CreatedSubmissionStep = CreatedSubmission & {
  email: string;
  gameTitle: string;
  gameType: GameType;
};

export type SubmissionDetailsFormProps = {
  /** The types the settings allow, in the settings' order. */
  allowedGameTypes: readonly GameType[];
  /** The developer terms version the form shows (`developer-terms@r<n>`). */
  termsVersion: string;
  /** Where the developer terms are read. */
  termsHref: string;
  check: BotCheckControl;
  onCreated: (created: CreatedSubmissionStep) => void;
};

type FieldName = keyof SubmissionFormInput;

const FIELD_NAMES = Object.keys(EMPTY_SUBMISSION_FORM);

function isFormField(path: string): path is FieldName {
  return FIELD_NAMES.includes(path);
}

/** Puts the API's field problems next to their fields; focus goes to the first. */
function showFieldIssues(error: unknown, setError: UseFormSetError<SubmissionFormInput>): void {
  let isFirst = true;
  for (const issue of fieldIssuesOf(error)) {
    const name = issue.path.split('.')[0] ?? '';
    if (isFormField(name)) {
      setError(name, { message: issue.message }, { shouldFocus: isFirst });
      isFirst = false;
    }
  }
}

/** A group of fields with its own heading. */
function FormSection({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-2 text-title-small text-ink">{title}</legend>
      {children}
    </fieldset>
  );
}

/** A checkbox with its label beside it and its error below. */
function Checkbox({
  id,
  label,
  error,
  inputProps,
}: {
  id: string;
  label: ReactNode;
  error: string | undefined;
  inputProps: JSX.IntrinsicElements['input'];
}): JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md bg-surf2 px-3.5 py-2 text-body-sm"
      >
        <input id={id} type="checkbox" className="size-4 shrink-0 accent-acc" {...inputProps} />
        <span>{label}</span>
      </label>
      {error === undefined ? null : (
        <p id={errorId(id)} className="text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The submission form (P6-FE-02): the developer, the game, licensing and ads, and the two required
 * confirmations, checked with the shared contract. Sent with the bot-check token (decision 0029) and an
 * `Idempotency-Key` kept while the same form is retried, so a double click or a retry creates one
 * submission. A refused send keeps what was typed and shows each problem next to its field.
 */
export function SubmissionDetailsForm({
  allowedGameTypes,
  termsVersion: shownTermsVersion,
  termsHref,
  check,
  onCreated,
}: SubmissionDetailsFormProps): JSX.Element {
  const idempotency = useIdempotencyKey();
  const sending = useRef(false);
  const [termsVersion, setTermsVersion] = useState(shownTermsVersion);
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<SubmissionFormInput, unknown, SubmissionFormValues>({
    resolver: zodResolver(SubmissionFormSchema),
    defaultValues: EMPTY_SUBMISSION_FORM,
  });

  async function send(values: SubmissionFormValues): Promise<void> {
    setFailure(null);
    if (check.token === null) {
      setFailure(BOT_CHECK_PENDING_MESSAGE);
      return;
    }
    // A second click while the first is on its way sends nothing.
    if (sending.current) {
      return;
    }
    sending.current = true;
    const body = submissionBody(values, termsVersion, check.token);
    try {
      // The key follows the form's data, not the bot-check token, which is new on every try.
      const created = await createSubmission(body, idempotency.keyFor({ ...values, termsVersion }));
      idempotency.forget();
      onCreated({
        ...created,
        email: values.email,
        gameTitle: values.gameTitle,
        gameType: values.gameType,
      });
    } catch (error) {
      setFailure(createSubmissionErrorMessage(error));
      showFieldIssues(error, setError);
      const currentVersion = changedTermsVersion(error);
      if (currentVersion !== null) {
        // The developer agrees again, to the version the API now asks for.
        setTermsVersion(currentVersion);
        setValue('acceptedTerms', false);
        setError('acceptedTerms', { message: TERMS_CHANGED_MESSAGE }, { shouldFocus: true });
      }
      if (isGameTypeRefusal(error)) {
        setError('gameType', { message: GAME_TYPE_NOT_ALLOWED_MESSAGE }, { shouldFocus: true });
      }
      // A bot-check token is good for one check: the widget runs again for the next try.
      check.reset();
    } finally {
      sending.current = false;
    }
  }

  const fieldProps = (name: Exclude<FieldName, 'supportedDevices'>) => ({
    ...inputErrorProps(`submission-${name}`, errors[name]?.message),
    ...register(name),
  });
  const field = (name: FieldName) => ({
    htmlFor: `submission-${name}`,
    ...fieldError(errors[name]?.message),
  });
  const devicesError = errors.supportedDevices?.message;

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(send)(event)}
      className="flex flex-col gap-8"
    >
      {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}

      <FormSection title="About you">
        <Field label="Developer or studio name" {...field('developerName')}>
          <Input
            id="submission-developerName"
            autoComplete="organization"
            {...fieldProps('developerName')}
          />
        </Field>
        <Field label="Contact name" {...field('contactName')}>
          <Input id="submission-contactName" autoComplete="name" {...fieldProps('contactName')} />
        </Field>
        <Field
          label="Email"
          hint="We send a link to confirm it, and every update about your game."
          {...field('email')}
        >
          <Input id="submission-email" type="email" autoComplete="email" {...fieldProps('email')} />
        </Field>
        <Field label="Website (optional)" hint="An https:// address." {...field('website')}>
          <Input id="submission-website" type="url" autoComplete="url" {...fieldProps('website')} />
        </Field>
      </FormSection>

      <FormSection title="About the game">
        <Field label="Game title" {...field('gameTitle')}>
          <Input id="submission-gameTitle" {...fieldProps('gameTitle')} />
        </Field>
        <Field
          label="Description"
          hint="At least 20 characters: what the game is and how it plays."
          {...field('description')}
        >
          <Textarea id="submission-description" rows={5} {...fieldProps('description')} />
        </Field>
        <Field label="Game type" {...field('gameType')}>
          <Select id="submission-gameType" {...fieldProps('gameType')}>
            <option value="" disabled>
              Choose the game’s type
            </option>
            {allowedGameTypes.map((type) => (
              <option key={type} value={type}>
                {GAME_TYPE_NAMES[type]}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Game or demo address (optional)"
          hint="An https:// address where we can play it. Needed for a game on your own website."
          {...field('externalUrl')}
        >
          <Input id="submission-externalUrl" type="url" {...fieldProps('externalUrl')} />
        </Field>
        <Field
          label="Suggested categories (optional)"
          hint="Up to 5, separated by commas. For example: Puzzle, Arcade."
          {...field('proposedCategories')}
        >
          <Input id="submission-proposedCategories" {...fieldProps('proposedCategories')} />
        </Field>
        <fieldset
          className="flex flex-col gap-2"
          {...(devicesError === undefined
            ? {}
            : { 'aria-describedby': errorId('submission-supportedDevices') })}
        >
          <legend className="mb-1.5 text-body-sm font-semibold text-ink">Devices it runs on</legend>
          {SUPPORTED_DEVICES.map((device) => (
            <label
              key={device}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md bg-surf2 px-3.5 text-body-sm"
            >
              <input
                type="checkbox"
                value={device}
                className="size-4 accent-acc"
                {...(devicesError === undefined ? {} : { 'aria-invalid': true })}
                {...register('supportedDevices')}
              />
              {DEVICE_NAMES[device]}
            </label>
          ))}
          {devicesError === undefined ? null : (
            <p id={errorId('submission-supportedDevices')} className="text-meta text-danger">
              {devicesError}
            </p>
          )}
        </fieldset>
        <Field
          label="Controls (optional)"
          hint="Keys, mouse or touch: how to play."
          {...field('controls')}
        >
          <Textarea id="submission-controls" rows={3} {...fieldProps('controls')} />
        </Field>
      </FormSection>

      <FormSection title="Licensing and ads">
        <Field
          label="Licensing information (optional)"
          hint="Who owns the game, and the licences of any music, art or code you did not make."
          {...field('licenseInfo')}
        >
          <Textarea id="submission-licenseInfo" rows={3} {...fieldProps('licenseInfo')} />
        </Field>
        <Field
          label="Existing ads or third-party SDKs (optional)"
          hint="Name any ad network, analytics or other SDK in the game. Leave it empty if there is none."
          {...field('thirdPartySdkDetails')}
        >
          <Textarea
            id="submission-thirdPartySdkDetails"
            rows={3}
            {...fieldProps('thirdPartySdkDetails')}
          />
        </Field>
        <Field label="Anything else (optional)" {...field('additionalNotes')}>
          <Textarea id="submission-additionalNotes" rows={3} {...fieldProps('additionalNotes')} />
        </Field>
      </FormSection>

      <FormSection title="Agreement">
        <Checkbox
          id="submission-hasDistributionRights"
          label="I made this game, or I have the right to distribute it."
          error={errors.hasDistributionRights?.message}
          inputProps={fieldProps('hasDistributionRights')}
        />
        <Checkbox
          id="submission-acceptedTerms"
          label={
            <>
              I have read and agree to the{' '}
              <Link href={termsHref} target="_blank" rel="noopener">
                developer terms (opens in a new tab)
              </Link>
              .
            </>
          }
          error={errors.acceptedTerms?.message}
          inputProps={fieldProps('acceptedTerms')}
        />
      </FormSection>

      <div className="flex flex-col items-start gap-4">
        <BotCheck check={check} />
        <Button type="submit" variant="accent" size="lg" disabled={isSubmitting}>
          {isSubmitting ? 'Sending…' : 'Send and add files'}
        </Button>
      </div>
    </form>
  );
}
