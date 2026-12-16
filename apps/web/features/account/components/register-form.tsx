'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  PLAYER_PASSWORD_MIN_LENGTH,
  PlayerRegisterBodySchema,
  type PlayerRegisterBody,
} from '@zappyo/validation';
import Link from 'next/link';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';

import { Button, Field, Input } from '@zappyo/ui';

import { BotCheck, useBotCheck } from '@/features/bot-check';
import { routes } from '@/lib/routes';
import { register as registerAccount } from '@/services/player-auth.service';

import { accountErrorMessage } from '../lib/account-messages';
import { fieldError, inputErrorProps } from '../lib/field-props';
import { FormAlert } from './form-alert';

const RegisterFormSchema = PlayerRegisterBodySchema.omit({ botCheckToken: true });
type RegisterFormValues = Omit<PlayerRegisterBody, 'botCheckToken'>;

export const BOT_CHECK_PENDING_MESSAGE = 'Wait for the security check to finish, then try again.';

/**
 * `/register`. The API answers every email with the same message (an email already in use gets a note in
 * its inbox, not an error here), and registering does not log in: the player confirms the email, then logs
 * in (BE-0020). The bot check (decision 0029) must pass before the form is sent; a token is good once, so
 * a refused send runs the check again.
 */
export function RegisterForm({ botCheckSiteKey }: { botCheckSiteKey: string }): JSX.Element {
  const check = useBotCheck(botCheckSiteKey);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(RegisterFormSchema),
    defaultValues: { displayName: '', email: '', password: '' },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    if (check.token === null) {
      setFailure(BOT_CHECK_PENDING_MESSAGE);
      return;
    }
    try {
      setDone(await registerAccount({ ...values, botCheckToken: check.token }));
    } catch (error) {
      setFailure(accountErrorMessage(error));
      check.reset();
    }
  });

  if (done !== null) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="info">{done}</FormAlert>
        <Link href={routes.login()} className="text-body-sm">
          Go to log in
        </Link>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
      <Field htmlFor="register-name" label="Name" {...fieldError(errors.displayName?.message)}>
        <Input
          id="register-name"
          autoComplete="nickname"
          {...inputErrorProps('register-name', errors.displayName?.message)}
          {...register('displayName')}
        />
      </Field>
      <Field htmlFor="register-email" label="Email" {...fieldError(errors.email?.message)}>
        <Input
          id="register-email"
          type="email"
          autoComplete="email"
          {...inputErrorProps('register-email', errors.email?.message)}
          {...register('email')}
        />
      </Field>
      <Field
        htmlFor="register-password"
        label="Password"
        hint={`At least ${String(PLAYER_PASSWORD_MIN_LENGTH)} characters.`}
        {...fieldError(errors.password?.message)}
      >
        <Input
          id="register-password"
          type="password"
          autoComplete="new-password"
          {...inputErrorProps('register-password', errors.password?.message)}
          {...register('password')}
        />
      </Field>
      <BotCheck check={check} />
      <Button type="submit" variant="accent" size="lg" disabled={isSubmitting} className="mt-2">
        {isSubmitting ? 'Creating your account…' : 'Create account'}
      </Button>
      <p className="text-body-sm text-mute">
        Already have an account? <Link href={routes.login()}>Log in</Link>
      </p>
    </form>
  );
}
