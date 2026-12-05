'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { Dialog, DialogContent } from '@zappyo/ui';

import { apiClient } from '@/services/api-client';

import { LoginForm } from './login-form';
import { TwoFactorChallengeForm } from './two-factor-challenge-form';

type SignInAgainDialogProps = {
  open: boolean;
  /** The signed-out admin's email: the same admin signs in again. */
  email: string;
  /** The session is full again. */
  onSignedIn: () => void;
};

type Step = 'password' | 'code';

/**
 * **Sign in again** (kyp/adminpanel/roles-and-permissions.md section 7): opens on top of the current page
 * when the session has ended, so whatever the admin was typing stays where it is. It cannot be dismissed;
 * the admin signs in (the password, then the code if two-factor is on) or reloads. After it, requests go out again and
 * every loaded list is fetched again; the failed change can then simply be saved again.
 */
export function SignInAgainDialog({
  open,
  email,
  onSignedIn,
}: SignInAgainDialogProps): JSX.Element {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>('password');

  function finish(): void {
    apiClient.resumeSession();
    void queryClient.invalidateQueries();
    setStep('password');
    onSignedIn();
  }

  return (
    <Dialog open={open}>
      <DialogContent
        title="Sign in again"
        description="Your session has ended. Sign in to carry on: your work on this page is kept."
        showClose={false}
        onEscapeKeyDown={(event) => {
          event.preventDefault();
        }}
        onInteractOutside={(event) => {
          event.preventDefault();
        }}
      >
        {step === 'password' ? (
          <LoginForm
            next={null}
            fixedEmail={email}
            onSignedIn={(next) => {
              if (next === 'VERIFY_TOTP') {
                setStep('code');
              } else {
                finish();
              }
            }}
          />
        ) : (
          <TwoFactorChallengeForm
            next={null}
            onVerified={finish}
            onExpired={() => {
              setStep('password');
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
