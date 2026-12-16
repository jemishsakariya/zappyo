'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { DeletePlayerAccountBodySchema, type DeletePlayerAccountBody } from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';

import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Field,
  Input,
  useToast,
} from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { deleteAccount } from '@/services/player-auth.service';
import { fieldError, inputErrorProps } from '@/lib/field-props';

import { accountErrorMessage, WRONG_PASSWORD_MESSAGE } from '../lib/account-messages';

export type DeleteAccountDialogProps = {
  /** Forgets the player and leaves the account page, once the account is deleted. */
  onDeleted: () => void;
};

/**
 * "Delete my account": a dialog that asks for the password, so a session left open cannot delete the
 * account (BE-0024). The confirm is the only danger button (FE-0014).
 */
export function DeleteAccountDialog({ onDeleted }: DeleteAccountDialogProps): JSX.Element {
  const { showToast } = useToast();
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<DeletePlayerAccountBody>({
    resolver: zodResolver(DeletePlayerAccountBodySchema),
    defaultValues: { password: '' },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      await deleteAccount(values);
      showToast('Your account is deleted');
      onDeleted();
    } catch (error) {
      setFailure(accountErrorMessage(error, { wrongMessage: WRONG_PASSWORD_MESSAGE }));
    }
  });

  return (
    <Dialog
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          reset();
          setFailure(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="soft" size="md" className="self-start">
          Delete my account
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Delete your account?"
        description="Your account, favorites, history and saved progress are deleted for good. This cannot be undone."
      >
        <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
          <Field
            htmlFor="delete-password"
            label="Your password"
            {...fieldError(errors.password?.message)}
          >
            <Input
              id="delete-password"
              type="password"
              autoComplete="current-password"
              {...inputErrorProps('delete-password', errors.password?.message)}
              {...register('password')}
            />
          </Field>
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild>
              <Button variant="soft" size="md">
                Keep my account
              </Button>
            </DialogClose>
            <Button type="submit" variant="danger" size="md" disabled={isSubmitting}>
              {isSubmitting ? 'Deleting…' : 'Delete account'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
