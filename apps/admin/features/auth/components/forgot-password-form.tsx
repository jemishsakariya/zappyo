'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ForgotPasswordBodySchema, type ForgotPasswordBody } from '@zappyo/validation';
import Link from 'next/link';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';

import { Button, Field, Input, errorId } from '@zappyo/ui';

import { routes } from '@/lib/routes';

import { requestPasswordReset } from '../api/auth.api';
import { signInErrorMessage } from '../lib/auth-messages';

/**
 * The same answer for every email, known or not: the screen never reveals who has an account
 * (kyp/adminpanel/security.md section 3).
 */
export const RESET_LINK_SENT_MESSAGE =
  'If that email belongs to an admin account, a link to choose a new password is on its way. The link works for 30 minutes.';
const SEND_FAILED_MESSAGE = 'We could not send the link. Please try again.';
const FIELD_ID = 'forgot-email';

/** `/forgot-password`: asks for a reset link by email. */
export function ForgotPasswordForm(): JSX.Element {
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordBody>({
    resolver: zodResolver(ForgotPasswordBodySchema),
    defaultValues: { email: '' },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      await requestPasswordReset(values);
      setSent(true);
    } catch (error) {
      setFailure(signInErrorMessage(error, SEND_FAILED_MESSAGE, SEND_FAILED_MESSAGE));
    }
  });

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="rounded-md bg-surf2 px-4 py-3 text-body-sm">
          {RESET_LINK_SENT_MESSAGE}
        </p>
        <Button asChild variant="soft">
          <Link href={routes.login()}>Back to sign in</Link>
        </Button>
      </div>
    );
  }

  const fieldError = errors.email?.message;
  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <p className="text-body-sm text-mute">
        Enter the email of your admin account. We will send you a link to choose a new password.
      </p>
      {failure !== null && (
        <p role="alert" className="rounded-md bg-surf2 px-4 py-3 text-body-sm text-danger">
          {failure}
        </p>
      )}
      <Field
        htmlFor={FIELD_ID}
        label="Email"
        {...(fieldError === undefined ? {} : { error: fieldError })}
      >
        <Input
          id={FIELD_ID}
          type="email"
          autoComplete="username"
          className="h-10"
          aria-invalid={fieldError === undefined ? undefined : true}
          aria-describedby={fieldError === undefined ? undefined : errorId(FIELD_ID)}
          {...register('email')}
        />
      </Field>
      <Button type="submit" variant="accent" disabled={isSubmitting} className="mt-2">
        {isSubmitting ? 'Sending…' : 'Send the link'}
      </Button>
      <Link href={routes.login()} className="self-center text-body-sm text-mute underline">
        Back to sign in
      </Link>
    </form>
  );
}
