'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  TotpConfirmBodySchema,
  type TotpConfirmBody,
  type TotpEnrolment,
} from '@zappyo/validation';
import { Copy } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ChangeEvent, type JSX } from 'react';
import { useForm } from 'react-hook-form';

import { Button, Field, Input, errorId } from '@zappyo/ui';

import { toast } from '@/components/feedback/toast-store';
import { routes } from '@/lib/routes';
import { apiClient } from '@/services/api-client';
import { isApiError } from '@/services/api-error';

import { confirmTotpEnrolment, startTotpEnrolment } from '../api/auth.api';
import { signInErrorMessage, WRONG_CODE_MESSAGE } from '../lib/auth-messages';
import {
  ONE_TIME_CODE_INPUT_CLASS,
  ONE_TIME_CODE_LENGTH,
  groupSecret,
  onlyDigits,
} from '../lib/one-time-code';

import { RecoveryCodesList } from './recovery-codes-list';
import { TotpQrCode } from './totp-qr-code';

type TwoFactorSetupWizardProps = {
  /** The checked page to go to when setup is done (`safeNextPath`), or `null` for the dashboard. */
  next: string | null;
};

type Step = 'scan' | 'confirm' | 'codes';

const STEP_TITLES: Record<Step, string> = {
  scan: 'Scan the code',
  confirm: 'Enter a code',
  codes: 'Save your recovery codes',
};
const STEP_NUMBERS: Record<Step, number> = { scan: 1, confirm: 2, codes: 3 };
const CODE_FIELD_ID = 'two-factor-setup-code';
const SETUP_FAILED_MESSAGE = 'We could not start two-factor setup. Please try again.';
const ALERT_CLASS = 'rounded-md bg-surf2 px-4 py-3 text-body-sm text-danger';

/**
 * `/two-factor/setup`: first-time two-factor enrolment in three steps (kyp/adminpanel/roles-and-permissions.md
 * section 8). 1. Scan the QR code or type the key. 2. Confirm with a code from the app. 3. Save the recovery
 * codes, shown only now; Continue stays disabled until "I have saved these codes" is ticked.
 */
export function TwoFactorSetupWizard({ next }: TwoFactorSetupWizardProps): JSX.Element {
  const router = useRouter();
  const [step, setStep] = useState<Step>('scan');
  const [enrolment, setEnrolment] = useState<TotpEnrolment | null>(null);
  const [loadFailure, setLoadFailure] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const started = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);

  async function start(): Promise<void> {
    setLoadFailure(null);
    try {
      setEnrolment(await startTotpEnrolment());
    } catch (error) {
      if (isApiError(error, 'UNAUTHENTICATED')) {
        setExpired(true);
        return;
      }
      setLoadFailure(signInErrorMessage(error, SETUP_FAILED_MESSAGE, SETUP_FAILED_MESSAGE));
    }
  }

  // One new secret per visit. The ref keeps React's development double-run from asking twice.
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void start();
    }
  }, []);

  // Each new step moves the focus to its title, so screen readers hear where they are.
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  async function copySecret(secret: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(secret);
      toast.success('Key copied.');
    } catch {
      toast.error(null, 'Could not copy. Select the key and copy it by hand.');
    }
  }

  if (expired) {
    return (
      <div className="flex flex-col gap-4">
        <p role="alert" className={ALERT_CLASS}>
          Your sign-in has expired. Please sign in again.
        </p>
        <Button asChild variant="accent">
          <Link href={routes.login(next)}>Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <section aria-labelledby="two-factor-setup-step" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="label-mono text-mute">Step {STEP_NUMBERS[step]} of 3</p>
        <h2
          id="two-factor-setup-step"
          ref={heading}
          tabIndex={-1}
          className="text-title-small outline-none"
        >
          {STEP_TITLES[step]}
        </h2>
      </div>

      {step === 'scan' && (
        <>
          <p className="text-body-sm text-mute">
            Open your authenticator app (for example Google Authenticator, Microsoft Authenticator
            or 1Password), add an account and scan this code.
          </p>
          {loadFailure !== null && (
            <div className="flex flex-col gap-3">
              <p role="alert" className={ALERT_CLASS}>
                {loadFailure}
              </p>
              <Button variant="soft" onClick={() => void start()}>
                Try again
              </Button>
            </div>
          )}
          {enrolment !== null && (
            <>
              <div className="self-center">
                <TotpQrCode otpauthUrl={enrolment.otpauthUrl} />
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-body-sm">Cannot scan it? Type this key into the app instead:</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-md bg-surf2 px-3 py-2 font-mono text-body-sm break-all">
                    {groupSecret(enrolment.secret)}
                  </code>
                  <Button
                    variant="soft"
                    size="sm"
                    aria-label="Copy the key"
                    onClick={() => void copySecret(enrolment.secret)}
                  >
                    <Copy aria-hidden="true" />
                    Copy
                  </Button>
                </div>
              </div>
            </>
          )}
          <Button
            variant="accent"
            disabled={enrolment === null}
            onClick={() => {
              setStep('confirm');
            }}
          >
            Next
          </Button>
        </>
      )}

      {step === 'confirm' && (
        <ConfirmStep
          onBack={() => {
            setStep('scan');
          }}
          onConfirmed={(codes) => {
            setRecoveryCodes(codes);
            setStep('codes');
          }}
          onExpired={() => {
            setExpired(true);
          }}
        />
      )}

      {step === 'codes' && (
        <>
          <p className="text-body-sm text-mute">
            If you lose your phone, each of these codes signs you in once. They are shown only now:
            copy or download them and keep them somewhere safe.
          </p>
          <RecoveryCodesList codes={recoveryCodes} />
          <label className="flex items-center gap-2 text-body-sm">
            <input
              type="checkbox"
              checked={saved}
              onChange={(event) => {
                setSaved(event.target.checked);
              }}
              className="size-4 accent-acc"
            />
            I have saved these codes
          </label>
          <Button
            variant="accent"
            disabled={!saved}
            onClick={() => {
              router.replace(next ?? routes.dashboard());
            }}
          >
            Continue
          </Button>
        </>
      )}
    </section>
  );
}

type ConfirmStepProps = {
  onBack: () => void;
  onConfirmed: (recoveryCodes: string[]) => void;
  onExpired: () => void;
};

/** Step 2: the first code from the app. It sends itself at six digits, like the sign-in step. */
function ConfirmStep({ onBack, onConfirmed, onExpired }: ConfirmStepProps): JSX.Element {
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setValue,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<TotpConfirmBody>({
    resolver: zodResolver(TotpConfirmBodySchema),
    defaultValues: { code: '' },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      const result = await confirmTotpEnrolment(values);
      // The session is now full and has a new token, so a new CSRF token.
      await apiClient.refreshCsrfToken();
      onConfirmed(result.recoveryCodes);
    } catch (error) {
      if (isApiError(error, 'UNAUTHENTICATED')) {
        onExpired();
        return;
      }
      setFailure(signInErrorMessage(error, WRONG_CODE_MESSAGE));
      setValue('code', '');
      setFocus('code');
    }
  });

  const codeField = register('code');

  function onCodeChange(event: ChangeEvent<HTMLInputElement>): void {
    const digits = onlyDigits(event.target.value);
    event.target.value = digits;
    void codeField.onChange(event);
    if (digits.length === ONE_TIME_CODE_LENGTH && !isSubmitting) {
      void submit();
    }
  }

  const fieldError = errors.code?.message;
  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <p className="text-body-sm text-mute">
        Type the six-digit code your app now shows for Zappyo Admin.
      </p>
      {failure !== null && (
        <p role="alert" className={ALERT_CLASS}>
          {failure}
        </p>
      )}
      <Field
        htmlFor={CODE_FIELD_ID}
        label="Six-digit code"
        {...(fieldError === undefined ? {} : { error: fieldError })}
      >
        <Input
          id={CODE_FIELD_ID}
          inputMode="numeric"
          autoComplete="one-time-code"
          readOnly={isSubmitting}
          className={ONE_TIME_CODE_INPUT_CLASS}
          aria-invalid={fieldError === undefined ? undefined : true}
          aria-describedby={fieldError === undefined ? undefined : errorId(CODE_FIELD_ID)}
          {...codeField}
          onChange={onCodeChange}
        />
      </Field>
      <div className="flex gap-2">
        <Button variant="soft" onClick={onBack} disabled={isSubmitting}>
          Back
        </Button>
        <Button type="submit" variant="accent" disabled={isSubmitting} className="flex-1">
          {isSubmitting ? 'Checking…' : 'Confirm'}
        </Button>
      </div>
    </form>
  );
}
