'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { AdminNewPasswordSchema } from '@zappyo/validation';
import Link from 'next/link';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button, Field, Input, errorId, hintId } from '@zappyo/ui';

import { routes } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import { resetPassword } from '../api/auth.api';
import { signInErrorMessage } from '../lib/auth-messages';

type ResetPasswordFormProps = {
  /** The token from the emailed link (`?token=`), or `null` when the link had none. */
  token: string | null;
};

/** The shared password rules, plus typing it twice (the second field is only checked here). */
const ResetFormSchema = z
  .object({
    password: AdminNewPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'The two passwords are not the same.',
    path: ['confirmPassword'],
  });

type ResetFormValues = z.infer<typeof ResetFormSchema>;

export const INVALID_LINK_MESSAGE = 'This link has expired or was already used. Ask for a new one.';
const SAVE_FAILED_MESSAGE = 'We could not save your password. Please try again.';
const PASSWORD_HINT = 'At least 12 characters. A long phrase is easiest to remember.';

/**
 * `/reset-password?token=…`: choose a new password from a reset link, or the first password from an
 * invite link (both use this page). It sets no session: the admin then signs in with the new password
 * and two-factor.
 */
export function ResetPasswordForm({ token }: ResetPasswordFormProps): JSX.Element {
  const [done, setDone] = useState(false);
  const [linkInvalid, setLinkInvalid] = useState(token === null);
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetFormValues>({
    resolver: zodResolver(ResetFormSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const submit = handleSubmit(async ({ password }) => {
    if (token === null) {
      return;
    }
    setFailure(null);
    try {
      await resetPassword({ token, password });
      setDone(true);
    } catch (error) {
      if (isApiError(error, 'INVALID_TOKEN')) {
        setLinkInvalid(true);
        return;
      }
      setFailure(signInErrorMessage(error, SAVE_FAILED_MESSAGE, SAVE_FAILED_MESSAGE));
    }
  });

  if (linkInvalid) {
    return (
      <div className="flex flex-col gap-4">
        <p role="alert" className="rounded-md bg-surf2 px-4 py-3 text-body-sm text-danger">
          {INVALID_LINK_MESSAGE}
        </p>
        <Button asChild variant="accent">
          <Link href={routes.forgotPassword()}>Ask for a new link</Link>
        </Button>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="rounded-md bg-surf2 px-4 py-3 text-body-sm">
          Your password is saved. Sign in with it now.
        </p>
        <Button asChild variant="accent">
          <Link href={routes.login()}>Sign in</Link>
        </Button>
      </div>
    );
  }

  const passwordError = errors.password?.message;
  const confirmError = errors.confirmPassword?.message;
  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {failure !== null && (
        <p role="alert" className="rounded-md bg-surf2 px-4 py-3 text-body-sm text-danger">
          {failure}
        </p>
      )}
      <Field
        htmlFor="reset-password"
        label="New password"
        hint={PASSWORD_HINT}
        {...(passwordError === undefined ? {} : { error: passwordError })}
      >
        <Input
          id="reset-password"
          type="password"
          autoComplete="new-password"
          className="h-10"
          aria-invalid={passwordError === undefined ? undefined : true}
          // The field shows the hint, or the error in its place.
          aria-describedby={
            passwordError === undefined ? hintId('reset-password') : errorId('reset-password')
          }
          {...register('password')}
        />
      </Field>
      <Field
        htmlFor="reset-confirm"
        label="Type it again"
        {...(confirmError === undefined ? {} : { error: confirmError })}
      >
        <Input
          id="reset-confirm"
          type="password"
          autoComplete="new-password"
          className="h-10"
          aria-invalid={confirmError === undefined ? undefined : true}
          aria-describedby={confirmError === undefined ? undefined : errorId('reset-confirm')}
          {...register('confirmPassword')}
        />
      </Field>
      <Button type="submit" variant="accent" disabled={isSubmitting} className="mt-2">
        {isSubmitting ? 'Saving…' : 'Save the password'}
      </Button>
    </form>
  );
}
