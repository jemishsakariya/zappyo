'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  TotpVerifyBodySchema,
  TotpVerifyResultSchema,
  type TotpVerifyBody,
} from '@zappyo/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ChangeEvent, type JSX } from 'react';
import { useForm } from 'react-hook-form';

import { Button, Field, Input, errorId } from '@zappyo/ui';

import { routes } from '@/lib/routes';
import { apiClient } from '@/services/api-client';
import { isApiError } from '@/services/api-error';

import { signInErrorMessage, WRONG_CODE_MESSAGE } from '../lib/auth-messages';
import { ONE_TIME_CODE_INPUT_CLASS, ONE_TIME_CODE_LENGTH, onlyDigits } from '../lib/one-time-code';

type TwoFactorChallengeFormProps = {
  /** The checked page to return to after signing in (`safeNextPath`), or `null`. */
  next: string | null;
  /** Signing in again inside the panel: called when the session is full, instead of going to `next`. */
  onVerified?: () => void;
  /** Signing in again inside the panel: the password step has expired, go back to it. */
  onExpired?: () => void;
};

type Mode = 'app' | 'recovery';

const FIELD_ID = 'two-factor-code';

/**
 * `/login/two-factor`: the second sign-in step (kyp/adminpanel/roles-and-permissions.md section 9). The
 * six-digit field sends itself at six digits; "Use a recovery code" switches to a recovery code. After a
 * recovery code the screen says how many are left before going on.
 */
export function TwoFactorChallengeForm({
  next,
  onVerified,
  onExpired,
}: TwoFactorChallengeFormProps): JSX.Element {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('app');
  const [failure, setFailure] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [recoveryCodesLeft, setRecoveryCodesLeft] = useState<number | null>(null);
  const {
    register,
    handleSubmit,
    setValue,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<TotpVerifyBody>({
    resolver: zodResolver(TotpVerifyBodySchema),
    defaultValues: { code: '' },
  });
  const destination = next ?? routes.dashboard();

  function finish(): void {
    if (onVerified === undefined) {
      router.replace(destination);
    } else {
      onVerified();
    }
  }

  // The code is the only thing to do on this screen, so the field starts with focus.
  useEffect(() => {
    setFocus('code');
  }, [setFocus]);

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      const result = await apiClient.send('POST', '/auth/totp/verify', TotpVerifyResultSchema, {
        body: values,
      });
      // The full session has a new token, and so a new CSRF token.
      await apiClient.refreshCsrfToken();
      if (result.method === 'RECOVERY_CODE') {
        setRecoveryCodesLeft(result.recoveryCodesLeft);
        return;
      }
      finish();
    } catch (error) {
      if (isApiError(error, 'UNAUTHENTICATED')) {
        // The password step has expired (or was never done): start again.
        if (onExpired === undefined) {
          setExpired(true);
        } else {
          onExpired();
        }
        return;
      }
      setFailure(signInErrorMessage(error, WRONG_CODE_MESSAGE));
      if (mode === 'app') {
        setValue('code', '');
      }
      setFocus('code');
    }
  });

  function switchMode(): void {
    setMode(mode === 'app' ? 'recovery' : 'app');
    setFailure(null);
    setValue('code', '');
    // After React has drawn the other field.
    queueMicrotask(() => {
      setFocus('code');
    });
  }

  const codeField = register('code');

  function onAppCodeChange(event: ChangeEvent<HTMLInputElement>): void {
    const digits = onlyDigits(event.target.value);
    event.target.value = digits;
    void codeField.onChange(event);
    if (digits.length === ONE_TIME_CODE_LENGTH && !isSubmitting) {
      void submit();
    }
  }

  if (expired) {
    return (
      <div className="flex flex-col gap-4">
        <p role="alert" className="rounded-md bg-surf2 px-4 py-3 text-body-sm text-danger">
          Your sign-in has expired. Please sign in again.
        </p>
        <Button asChild variant="accent">
          <Link href={routes.login(next)}>Back to sign in</Link>
        </Button>
      </div>
    );
  }

  if (recoveryCodesLeft !== null) {
    return (
      <div className="flex flex-col gap-4">
        <div
          role="status"
          className="flex flex-col gap-2 rounded-md bg-surf2 px-4 py-3 text-body-sm"
        >
          <p>You signed in with a recovery code. That code cannot be used again.</p>
          <p className="font-semibold">{recoveryCodesLeftText(recoveryCodesLeft)}</p>
          <p className="text-mute">Make new codes on your Account page before you run out.</p>
        </div>
        <Button variant="accent" onClick={finish}>
          Continue
        </Button>
      </div>
    );
  }

  const fieldError = errors.code?.message;
  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <p className="text-body-sm text-mute">
        {mode === 'app'
          ? 'Enter the six-digit code from your authenticator app.'
          : 'Enter one of the recovery codes you saved when you set up two-factor.'}
      </p>
      {failure !== null && (
        <p role="alert" className="rounded-md bg-surf2 px-4 py-3 text-body-sm text-danger">
          {failure}
        </p>
      )}
      {mode === 'app' ? (
        <Field
          key="app"
          htmlFor={FIELD_ID}
          label="Six-digit code"
          {...(fieldError === undefined ? {} : { error: fieldError })}
        >
          <Input
            id={FIELD_ID}
            inputMode="numeric"
            autoComplete="one-time-code"
            readOnly={isSubmitting}
            className={ONE_TIME_CODE_INPUT_CLASS}
            aria-invalid={fieldError === undefined ? undefined : true}
            aria-describedby={fieldError === undefined ? undefined : errorId(FIELD_ID)}
            {...codeField}
            onChange={onAppCodeChange}
          />
        </Field>
      ) : (
        <Field
          key="recovery"
          htmlFor={FIELD_ID}
          label="Recovery code"
          {...(fieldError === undefined ? {} : { error: fieldError })}
        >
          <Input
            id={FIELD_ID}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            readOnly={isSubmitting}
            className="h-10 font-mono"
            aria-invalid={fieldError === undefined ? undefined : true}
            aria-describedby={fieldError === undefined ? undefined : errorId(FIELD_ID)}
            {...codeField}
          />
        </Field>
      )}
      <Button type="submit" variant="accent" disabled={isSubmitting} className="mt-2">
        {isSubmitting ? 'Checking…' : 'Verify'}
      </Button>
      <button
        type="button"
        onClick={switchMode}
        className="self-center text-body-sm text-mute underline"
      >
        {mode === 'app' ? 'Use a recovery code' : 'Use the code from your app'}
      </button>
    </form>
  );
}

/** "You have 3 recovery codes left." */
export function recoveryCodesLeftText(count: number): string {
  if (count === 0) {
    return 'You have no recovery codes left.';
  }
  return `You have ${String(count)} recovery ${count === 1 ? 'code' : 'codes'} left.`;
}
