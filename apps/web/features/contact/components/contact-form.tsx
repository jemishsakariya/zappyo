'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  ContactInquiryKeySchema,
  CreateContactMessageBodySchema,
  type ContactInquiryType,
} from '@zappyo/validation';
import { useEffect, useRef, useState, type JSX } from 'react';
import { useForm, type UseFormSetError } from 'react-hook-form';
import { z } from 'zod';

import { Button, Field, Input, Select, Textarea } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { BotCheck, useBotCheck } from '@/features/bot-check';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { fieldError, inputErrorProps } from '@/lib/field-props';
import {
  BOT_CHECK_PENDING_MESSAGE,
  fieldIssuesOf,
  publicFormErrorMessage,
} from '@/lib/form-messages';
import { sendContactMessage } from '@/services/contact.service';

/**
 * The shared contract without the bot-check token, which the widget gives. An empty topic gets a plain
 * message instead of the key pattern's.
 */
const ContactFormSchema = CreateContactMessageBodySchema.omit({ botCheckToken: true }).extend({
  inquiryType: z.string().min(1, 'Choose a topic.').pipe(ContactInquiryKeySchema),
});
type ContactFormValues = z.infer<typeof ContactFormSchema>;

const FIELD_NAMES = ['name', 'email', 'inquiryType', 'subject', 'message'] as const;
type ContactFieldName = (typeof FIELD_NAMES)[number];

const EMPTY_FORM: ContactFormValues = {
  name: '',
  email: '',
  inquiryType: '',
  subject: '',
  message: '',
};

export const MESSAGE_MIN_HINT = 'At least 10 characters.';

export type ContactFormProps = {
  /** The topics the form lists, in the admins' order (`GET /v1/contact/config`). */
  inquiryTypes: readonly ContactInquiryType[];
  botCheckSiteKey: string;
};

function isContactField(path: string): path is ContactFieldName {
  return FIELD_NAMES.some((name) => name === path);
}

/** Puts the API's field problems next to their fields; focus goes to the first. */
function showFieldIssues(error: unknown, setError: UseFormSetError<ContactFormValues>): void {
  let isFirst = true;
  for (const issue of fieldIssuesOf(error)) {
    if (isContactField(issue.path)) {
      setError(issue.path, { message: issue.message }, { shouldFocus: isFirst });
      isFirst = false;
    }
  }
}

/** What the visitor sees once the message is sent, with a way to write another. */
function SentNotice({
  email,
  onWriteAgain,
}: {
  email: string;
  onWriteAgain: () => void;
}): JSX.Element {
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    notice.current?.focus();
  }, []);
  return (
    <div ref={notice} tabIndex={-1} className="flex flex-col items-start gap-4 outline-none">
      <FormAlert tone="info">
        {`Thank you. Your message is on its way to the team. We will answer at ${email}.`}
      </FormAlert>
      <Button type="button" variant="soft" size="md" onClick={onWriteAgain}>
        Send another message
      </Button>
    </div>
  );
}

/**
 * The contact form (P6-FE-07): name, email, topic, subject and message, checked with the shared rules,
 * sent with the bot-check token (decision 0029) and an `Idempotency-Key` kept while the same message is
 * retried. A refused send keeps what was typed; the text is sent as typed and never drawn as HTML.
 */
export function ContactForm({ inquiryTypes, botCheckSiteKey }: ContactFormProps): JSX.Element {
  const check = useBotCheck(botCheckSiteKey);
  const idempotency = useIdempotencyKey();
  const [failure, setFailure] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(ContactFormSchema),
    defaultValues: EMPTY_FORM,
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    if (check.token === null) {
      setFailure(BOT_CHECK_PENDING_MESSAGE);
      return;
    }
    try {
      await sendContactMessage(
        { ...values, botCheckToken: check.token },
        idempotency.keyFor(values),
      );
      idempotency.forget();
      setSentTo(values.email);
    } catch (error) {
      setFailure(publicFormErrorMessage(error));
      showFieldIssues(error, setError);
      // A bot-check token is good for one check: the widget runs again for the next try.
      check.reset();
    }
  });

  if (sentTo !== null) {
    return (
      <SentNotice
        email={sentTo}
        onWriteAgain={() => {
          reset(EMPTY_FORM);
          check.reset();
          setSentTo(null);
        }}
      />
    );
  }

  const fieldProps = (name: ContactFieldName) => ({
    ...inputErrorProps(`contact-${name}`, errors[name]?.message),
    ...register(name),
  });

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
      <Field htmlFor="contact-name" label="Your name" {...fieldError(errors.name?.message)}>
        <Input id="contact-name" autoComplete="name" {...fieldProps('name')} />
      </Field>
      <Field htmlFor="contact-email" label="Your email" {...fieldError(errors.email?.message)}>
        <Input id="contact-email" type="email" autoComplete="email" {...fieldProps('email')} />
      </Field>
      <Field
        htmlFor="contact-inquiryType"
        label="Topic"
        {...fieldError(errors.inquiryType?.message)}
      >
        <Select id="contact-inquiryType" {...fieldProps('inquiryType')}>
          <option value="" disabled>
            Choose a topic
          </option>
          {inquiryTypes.map((type) => (
            <option key={type.key} value={type.key}>
              {type.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field htmlFor="contact-subject" label="Subject" {...fieldError(errors.subject?.message)}>
        <Input id="contact-subject" {...fieldProps('subject')} />
      </Field>
      <Field
        htmlFor="contact-message"
        label="Message"
        hint={MESSAGE_MIN_HINT}
        {...fieldError(errors.message?.message)}
      >
        <Textarea id="contact-message" rows={6} {...fieldProps('message')} />
      </Field>
      <BotCheck check={check} />
      <Button
        type="submit"
        variant="accent"
        size="lg"
        disabled={isSubmitting}
        className="mt-2 self-start"
      >
        {isSubmitting ? 'Sending…' : 'Send message'}
      </Button>
    </form>
  );
}
