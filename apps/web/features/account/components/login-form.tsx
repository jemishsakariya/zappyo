'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { PlayerLoginBodySchema, type PlayerLoginBody } from '@zappyo/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';

import { Button, Field, Input } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { applyTheme } from '@/features/theme';
import { routes } from '@/lib/routes';
import { login } from '@/services/player-auth.service';
import { fieldError, inputErrorProps } from '@/lib/field-props';

import { accountErrorMessage, WRONG_CREDENTIALS_MESSAGE } from '../lib/account-messages';
import { signedIn } from '../lib/session-store';

export type LoginFormProps = {
  /** The checked page to return to (`safeNextPath`), or `null` for the homepage. */
  next: string | null;
};

/**
 * `/login`. A wrong email and a wrong password get the same message (BE-0020). After logging in the page
 * takes the player's saved theme and returns to `next`.
 */
export function LoginForm({ next }: LoginFormProps): JSX.Element {
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PlayerLoginBody>({
    resolver: zodResolver(PlayerLoginBodySchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      const result = await login(values);
      signedIn(result.player, result.csrfToken);
      applyTheme(result.player.preferences.theme);
      router.replace(next ?? routes.home());
    } catch (error) {
      setFailure(accountErrorMessage(error, { wrongMessage: WRONG_CREDENTIALS_MESSAGE }));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
      <Field htmlFor="login-email" label="Email" {...fieldError(errors.email?.message)}>
        <Input
          id="login-email"
          type="email"
          autoComplete="email"
          {...inputErrorProps('login-email', errors.email?.message)}
          {...register('email')}
        />
      </Field>
      <Field htmlFor="login-password" label="Password" {...fieldError(errors.password?.message)}>
        <Input
          id="login-password"
          type="password"
          autoComplete="current-password"
          {...inputErrorProps('login-password', errors.password?.message)}
          {...register('password')}
        />
      </Field>
      <Button type="submit" variant="accent" size="lg" disabled={isSubmitting} className="mt-2">
        {isSubmitting ? 'Logging in…' : 'Log in'}
      </Button>
      <div className="flex flex-wrap justify-between gap-3 text-body-sm">
        <Link href={routes.forgotPassword()}>Forgot your password?</Link>
        <Link href={routes.register()}>Create an account</Link>
      </div>
    </form>
  );
}
