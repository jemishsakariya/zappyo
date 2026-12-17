'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { DisableTwoFactorBodySchema, type DisableTwoFactorBody } from '@zappyo/validation';
import { useId, useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';

import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Field,
  Input,
  errorId,
} from '@zappyo/ui';

import { toast } from '@/components/feedback/toast-store';

import { useDisableTwoFactor } from '../api/auth.queries';
import { signInErrorMessage } from '../lib/auth-messages';

export const WRONG_PASSWORD_MESSAGE = 'That password is not correct.';
const FAILED_MESSAGE = 'We could not turn off two-factor. Please try again.';

/**
 * "Turn off two-factor" on My account: a dialog that asks for the password again, as the API does. After
 * it, signing in needs only the email and password.
 */
export function TurnOffTwoFactorDialog(): JSX.Element {
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const passwordId = useId();
  const disable = useDisableTwoFactor();
  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<DisableTwoFactorBody>({
    resolver: zodResolver(DisableTwoFactorBodySchema),
    defaultValues: { password: '' },
  });

  function changeOpen(next: boolean): void {
    if (isSubmitting) {
      return;
    }
    if (!next) {
      reset();
      setFailure(null);
    }
    setOpen(next);
  }

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      await disable.mutateAsync(values);
      toast.success('Two-factor is off.');
      reset();
      setOpen(false);
    } catch (error) {
      setFailure(signInErrorMessage(error, WRONG_PASSWORD_MESSAGE, FAILED_MESSAGE));
      reset();
      setFocus('password');
    }
  });

  const fieldError = errors.password?.message;
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant="soft" className="text-danger">
          Turn off two-factor
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Turn off two-factor?"
        description="You will sign in with your email and password only. Your recovery codes stop working."
        showClose={false}
        className="max-w-110"
      >
        <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          {failure === null ? null : (
            <p role="alert" className="text-body-sm text-danger">
              {failure}
            </p>
          )}
          <Field
            htmlFor={passwordId}
            label="Your password"
            {...(fieldError === undefined ? {} : { error: fieldError })}
          >
            <Input
              id={passwordId}
              type="password"
              autoComplete="current-password"
              aria-invalid={fieldError === undefined ? undefined : true}
              aria-describedby={fieldError === undefined ? undefined : errorId(passwordId)}
              {...register('password')}
            />
          </Field>
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild>
              <Button variant="soft" disabled={isSubmitting}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="danger" disabled={isSubmitting}>
              {isSubmitting ? 'Working…' : 'Turn off two-factor'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
