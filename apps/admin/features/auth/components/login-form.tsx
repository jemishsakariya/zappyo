'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  AdminLoginBodySchema,
  AdminLoginResultSchema,
  type AdminLoginBody,
  type AdminLoginNextStep,
} from '@zappyo/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';

import { Button, Field, Input, errorId } from '@zappyo/ui';

import { routes } from '@/lib/routes';
import { apiClient } from '@/services/api-client';

import { signInErrorMessage, WRONG_CREDENTIALS_MESSAGE } from '../lib/auth-messages';

type LoginFormProps = {
  /** The checked page to return to after signing in (`safeNextPath`), or `null`. */
  next: string | null;
  /** Signing in again inside the panel: the email is the signed-out admin's and cannot be changed. */
  fixedEmail?: string;
  /**
   * Signing in again inside the panel: called with the next step instead of going to another page (and
   * the "Forgot your password?" link, which would leave the page, is not shown).
   */
  onSignedIn?: (step: AdminLoginNextStep) => void;
};

/** `/login`: email and password, the first of the two sign-in steps. */
export function LoginForm({ next, fixedEmail, onSignedIn }: LoginFormProps): JSX.Element {
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AdminLoginBody>({
    resolver: zodResolver(AdminLoginBodySchema),
    defaultValues: { email: fixedEmail ?? '', password: '' },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      const result = await apiClient.send('POST', '/auth/login', AdminLoginResultSchema, {
        body: values,
      });
      // The new session has its own CSRF token.
      await apiClient.refreshCsrfToken();
      if (onSignedIn !== undefined) {
        onSignedIn(result.next);
        return;
      }
      // Two-factor is optional (decision 0019): only an admin who turned it on types a code next.
      if (result.next === 'VERIFY_TOTP') {
        router.push(routes.loginTwoFactor(next));
      } else {
        router.replace(next ?? routes.dashboard());
      }
    } catch (error) {
      setFailure(signInErrorMessage(error, WRONG_CREDENTIALS_MESSAGE));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {failure !== null && (
        <p role="alert" className="rounded-md bg-surf2 px-4 py-3 text-body-sm text-danger">
          {failure}
        </p>
      )}
      <Field htmlFor="login-email" label="Email" {...fieldError(errors.email?.message)}>
        <Input
          id="login-email"
          type="email"
          autoComplete="username"
          readOnly={fixedEmail !== undefined}
          className="h-10"
          aria-invalid={errors.email === undefined ? undefined : true}
          aria-describedby={errors.email === undefined ? undefined : errorId('login-email')}
          {...register('email')}
        />
      </Field>
      <Field htmlFor="login-password" label="Password" {...fieldError(errors.password?.message)}>
        <Input
          id="login-password"
          type="password"
          autoComplete="current-password"
          className="h-10"
          aria-invalid={errors.password === undefined ? undefined : true}
          aria-describedby={errors.password === undefined ? undefined : errorId('login-password')}
          {...register('password')}
        />
      </Field>
      <Button type="submit" variant="accent" disabled={isSubmitting} className="mt-2">
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </Button>
      {onSignedIn === undefined && (
        <Link
          href={routes.forgotPassword()}
          className="self-center text-body-sm text-mute underline"
        >
          Forgot your password?
        </Link>
      )}
    </form>
  );
}

/** `{ error }` only when there is one, for props that may not be `undefined`. */
function fieldError(message: string | undefined): { error?: string } {
  return message === undefined ? {} : { error: message };
}
