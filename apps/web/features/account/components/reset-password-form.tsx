'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { PLAYER_PASSWORD_MIN_LENGTH, PlayerNewPasswordSchema } from '@zappyo/validation';
import Link from 'next/link';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button, Field, Input } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { routes } from '@/lib/routes';
import { resetPassword } from '@/services/player-auth.service';
import { fieldError, inputErrorProps } from '@/lib/field-props';

import { accountErrorMessage, EXPIRED_LINK_MESSAGE } from '../lib/account-messages';

const NewPasswordFormSchema = z.object({ password: PlayerNewPasswordSchema });
type NewPasswordForm = z.infer<typeof NewPasswordFormSchema>;

export type ResetPasswordFormProps = {
  /** The token from the emailed link, or `null` when the link had none. */
  token: string | null;
};

/**
 * `/reset-password?token=…`: a new password for the account of the emailed link. It logs the player out
 * everywhere and confirms the email (BE-0020), so the page sends them to log in.
 */
export function ResetPasswordForm({ token }: ResetPasswordFormProps): JSX.Element {
  const [failure, setFailure] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordForm>({
    resolver: zodResolver(NewPasswordFormSchema),
    defaultValues: { password: '' },
  });

  if (token === null) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="error">{EXPIRED_LINK_MESSAGE}</FormAlert>
        <Link href={routes.forgotPassword()} className="text-body-sm">
          Ask for a new link
        </Link>
      </div>
    );
  }

  if (isDone) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="info">Your new password is set. Log in with it.</FormAlert>
        <Link href={routes.login()} className="text-body-sm">
          Go to log in
        </Link>
      </div>
    );
  }

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      await resetPassword({ token, password: values.password });
      setIsDone(true);
    } catch (error) {
      setFailure(accountErrorMessage(error));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
      <Field
        htmlFor="reset-password"
        label="New password"
        hint={`At least ${String(PLAYER_PASSWORD_MIN_LENGTH)} characters.`}
        {...fieldError(errors.password?.message)}
      >
        <Input
          id="reset-password"
          type="password"
          autoComplete="new-password"
          {...inputErrorProps('reset-password', errors.password?.message)}
          {...register('password')}
        />
      </Field>
      <Button type="submit" variant="accent" size="lg" disabled={isSubmitting} className="mt-2">
        {isSubmitting ? 'Saving…' : 'Set my new password'}
      </Button>
    </form>
  );
}
