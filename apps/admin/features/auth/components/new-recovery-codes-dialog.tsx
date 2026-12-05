'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  RegenerateRecoveryCodesBodySchema,
  type RegenerateRecoveryCodesBody,
} from '@zappyo/validation';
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

import { useRegenerateRecoveryCodes } from '../api/auth.queries';
import { signInErrorMessage } from '../lib/auth-messages';

import { RecoveryCodesList } from './recovery-codes-list';
import { WRONG_PASSWORD_MESSAGE } from './turn-off-two-factor-dialog';

const FAILED_MESSAGE = 'We could not make new recovery codes. Please try again.';

/**
 * "Make new recovery codes" on My account: asks for the password again, as the API does, then shows the
 * ten new codes once. The old codes stop working at once.
 */
export function NewRecoveryCodesDialog(): JSX.Element {
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [codes, setCodes] = useState<readonly string[] | null>(null);
  const passwordId = useId();
  const regenerate = useRegenerateRecoveryCodes();
  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<RegenerateRecoveryCodesBody>({
    resolver: zodResolver(RegenerateRecoveryCodesBodySchema),
    defaultValues: { password: '' },
  });

  function changeOpen(next: boolean): void {
    if (isSubmitting) {
      return;
    }
    if (!next) {
      reset();
      setFailure(null);
      setCodes(null);
    }
    setOpen(next);
  }

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      const made = await regenerate.mutateAsync(values);
      reset();
      setCodes(made.recoveryCodes);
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
        <Button variant="soft">Make new recovery codes</Button>
      </DialogTrigger>
      {codes === null ? (
        <DialogContent
          title="Make new recovery codes?"
          description="You get ten new codes. Your old codes stop working at once."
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
              <Button type="submit" variant="accent" disabled={isSubmitting}>
                {isSubmitting ? 'Working…' : 'Make new codes'}
              </Button>
            </div>
          </form>
        </DialogContent>
      ) : (
        <DialogContent
          title="Your new recovery codes"
          description="Save them somewhere safe now: they are shown only once. Each code works one time."
          showClose={false}
          className="max-w-110"
        >
          <div className="flex flex-col gap-4">
            <RecoveryCodesList codes={codes} />
            <div className="flex justify-end">
              <DialogClose asChild>
                <Button variant="accent">I have saved them</Button>
              </DialogClose>
            </div>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}
