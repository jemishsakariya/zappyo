'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { AdminNewPasswordSchema, ChangePasswordBodySchema } from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { z } from 'zod';

import { Button, Field, Input, errorId, hintId } from '@zappyo/ui';

import { toast } from '@/components/feedback/toast-store';
import { isApiError } from '@/services/api-error';

import { useChangeMyPassword } from '../api/auth.queries';
import { signInErrorMessage } from '../lib/auth-messages';

import { AccountSection } from './account-section';

export const WRONG_CURRENT_PASSWORD_MESSAGE = 'Your current password is not right.';
export const SAME_PASSWORD_MESSAGE =
  'Choose a new password that is different from the current one.';
export const PASSWORD_CHANGED_MESSAGE = 'Password changed. Your other sessions are signed out.';
const FAILED_MESSAGE = 'We could not change your password. Please try again.';
const PASSWORD_HINT = 'At least 12 characters. A long phrase is easiest to remember.';

/** The shared rules, plus typing the new password twice and not reusing the current one. */
const ChangePasswordFormSchema = z
  .object({
    currentPassword: ChangePasswordBodySchema.shape.currentPassword,
    newPassword: AdminNewPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((values) => values.newPassword !== values.currentPassword, {
    message: SAME_PASSWORD_MESSAGE,
    path: ['newPassword'],
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: 'The two passwords are not the same.',
    path: ['confirmPassword'],
  });

type ChangePasswordValues = z.infer<typeof ChangePasswordFormSchema>;

const EMPTY: ChangePasswordValues = { currentPassword: '', newPassword: '', confirmPassword: '' };

type PasswordInputProps = {
  id: string;
  label: string;
  autoComplete: 'current-password' | 'new-password';
  error: string | undefined;
  hint?: string;
  registration: UseFormRegisterReturn;
};

/** The error when there is one, otherwise the hint. */
function describedByOf(
  id: string,
  error: string | undefined,
  hint: string | undefined,
): string | undefined {
  if (error !== undefined) {
    return errorId(id);
  }
  return hint === undefined ? undefined : hintId(id);
}

function PasswordInput({
  id,
  label,
  autoComplete,
  error,
  hint,
  registration,
}: PasswordInputProps): JSX.Element {
  return (
    <Field
      htmlFor={id}
      label={label}
      {...(hint === undefined ? {} : { hint })}
      {...(error === undefined ? {} : { error })}
    >
      <Input
        id={id}
        type="password"
        autoComplete={autoComplete}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedByOf(id, error, hint)}
        {...registration}
      />
    </Field>
  );
}

/**
 * "Change password" on My account. The API signs out every other session of the admin and gives this one
 * a new token; this session stays signed in.
 */
export function ChangePasswordForm(): JSX.Element {
  const [failure, setFailure] = useState<string | null>(null);
  const change = useChangeMyPassword();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(ChangePasswordFormSchema),
    defaultValues: EMPTY,
    mode: 'onTouched',
  });

  const submit = handleSubmit(async ({ currentPassword, newPassword }) => {
    setFailure(null);
    try {
      await change.mutateAsync({ currentPassword, newPassword });
      reset(EMPTY);
      toast.success(PASSWORD_CHANGED_MESSAGE);
    } catch (error) {
      if (isApiError(error, 'INVALID_CREDENTIALS')) {
        setError('currentPassword', { message: WRONG_CURRENT_PASSWORD_MESSAGE });
        setFocus('currentPassword');
        return;
      }
      setFailure(signInErrorMessage(error, FAILED_MESSAGE, FAILED_MESSAGE));
    }
  });

  return (
    <AccountSection title="Password">
      <p className="text-body-sm text-mute">
        Changing your password signs you out on every other device. This one stays signed in.
      </p>
      <form
        noValidate
        aria-label="Change password"
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-4"
      >
        {failure === null ? null : (
          <p role="alert" className="rounded-md bg-surf2 px-4 py-3 text-body-sm text-danger">
            {failure}
          </p>
        )}
        <PasswordInput
          id="account-current-password"
          label="Current password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          registration={register('currentPassword')}
        />
        <PasswordInput
          id="account-new-password"
          label="New password"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          error={errors.newPassword?.message}
          registration={register('newPassword')}
        />
        <PasswordInput
          id="account-confirm-password"
          label="Type the new password again"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          registration={register('confirmPassword')}
        />
        <div>
          <Button type="submit" variant="accent" disabled={isSubmitting}>
            {isSubmitting ? 'Changing…' : 'Change password'}
          </Button>
        </div>
      </form>
    </AccountSection>
  );
}
