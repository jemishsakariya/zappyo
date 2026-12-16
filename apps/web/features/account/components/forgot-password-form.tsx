'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { PlayerForgotPasswordBodySchema, type PlayerForgotPasswordBody } from '@zappyo/validation';
import Link from 'next/link';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';

import { Button, Field, Input } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { routes } from '@/lib/routes';
import { forgotPassword } from '@/services/player-auth.service';
import { fieldError, inputErrorProps } from '@/lib/field-props';

import { accountErrorMessage } from '../lib/account-messages';

/** `/forgot-password`: emails a link to set a new password. The answer is the same for every email. */
export function ForgotPasswordForm(): JSX.Element {
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PlayerForgotPasswordBody>({
    resolver: zodResolver(PlayerForgotPasswordBodySchema),
    defaultValues: { email: '' },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      setDone(await forgotPassword(values.email));
    } catch (error) {
      setFailure(accountErrorMessage(error));
    }
  });

  if (done !== null) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="info">{done}</FormAlert>
        <Link href={routes.login()} className="text-body-sm">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
      <Field htmlFor="forgot-email" label="Email" {...fieldError(errors.email?.message)}>
        <Input
          id="forgot-email"
          type="email"
          autoComplete="email"
          {...inputErrorProps('forgot-email', errors.email?.message)}
          {...register('email')}
        />
      </Field>
      <Button type="submit" variant="accent" size="lg" disabled={isSubmitting} className="mt-2">
        {isSubmitting ? 'Sending…' : 'Email me a link'}
      </Button>
      <Link href={routes.login()} className="text-body-sm">
        Back to log in
      </Link>
    </form>
  );
}
