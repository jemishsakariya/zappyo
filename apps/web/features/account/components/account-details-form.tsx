'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { PlayerDisplayNameSchema, PlayerThemeSchema, type Player } from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button, Field, Input, Select, useToast } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { applyTheme } from '@/features/theme';
import { updateAccount } from '@/services/player-auth.service';
import { fieldError, inputErrorProps } from '@/lib/field-props';

import { accountErrorMessage } from '../lib/account-messages';
import { playerChanged } from '../lib/session-store';

const DetailsFormSchema = z.object({
  displayName: PlayerDisplayNameSchema,
  theme: PlayerThemeSchema,
});
type DetailsForm = z.infer<typeof DetailsFormSchema>;

export type AccountDetailsFormProps = {
  player: Player;
};

/** The player's name and theme (BE-0024). A saved theme is applied at once on this device too. */
export function AccountDetailsForm({ player }: AccountDetailsFormProps): JSX.Element {
  const { showToast } = useToast();
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DetailsForm>({
    resolver: zodResolver(DetailsFormSchema),
    defaultValues: { displayName: player.displayName, theme: player.preferences.theme },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      const saved = await updateAccount({
        displayName: values.displayName,
        preferences: { theme: values.theme },
      });
      playerChanged(saved);
      applyTheme(saved.preferences.theme);
      showToast('Your details are saved');
    } catch (error) {
      setFailure(accountErrorMessage(error));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <h2 className="text-title-small">Your details</h2>
      {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
      <Field htmlFor="account-name" label="Name" {...fieldError(errors.displayName?.message)}>
        <Input
          id="account-name"
          autoComplete="nickname"
          {...inputErrorProps('account-name', errors.displayName?.message)}
          {...register('displayName')}
        />
      </Field>
      <Field htmlFor="account-theme" label="Theme">
        <Select id="account-theme" {...register('theme')}>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </Select>
      </Field>
      <Button
        type="submit"
        variant="solid"
        size="md"
        disabled={isSubmitting}
        className="self-start"
      >
        {isSubmitting ? 'Saving…' : 'Save'}
      </Button>
    </form>
  );
}
