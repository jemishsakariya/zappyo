'use client';

import { KeyRound } from 'lucide-react';
import { useState, type JSX } from 'react';
import { useFormContext } from 'react-hook-form';

import { Button } from '@zappyo/ui';

import { SecretField } from '@/components/form';

import type { ProviderFormValues } from '../lib/provider-form';

type SavedSecretFieldProps = {
  /** The secret's name in the provider's schema. */
  secret: string;
  label: string;
  hint: string;
  /** Whether the API holds a value: it never sends the value itself. */
  isSet: boolean;
  readOnly?: boolean | undefined;
};

/**
 * A write-only secret (kyp/adminpanel/security.md section 10): once saved it shows "Saved" and a
 * **Replace** button, never the value. Replace opens an empty secret box; leaving it empty keeps the saved
 * value. A secret not set yet is an empty secret box at once.
 */
export function SavedSecretField({
  secret,
  label,
  hint,
  isSet,
  readOnly = false,
}: SavedSecretFieldProps): JSX.Element {
  const { setValue } = useFormContext<ProviderFormValues>();
  const name = `secrets.${secret}` as const;
  const [replacing, setReplacing] = useState(!isSet);

  if (replacing && !readOnly) {
    return (
      <div className="flex flex-col gap-2">
        <SecretField<ProviderFormValues>
          name={name}
          label={label}
          hint={isSet ? `${hint} Leave it empty to keep the saved value.` : hint}
        />
        {isSet ? (
          <div>
            <Button
              variant="soft"
              size="sm"
              onClick={() => {
                // Back to the saved value: nothing typed is sent.
                setValue(name, '', { shouldDirty: true });
                setReplacing(false);
              }}
            >
              Keep the saved value
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      <p className="text-body-sm font-semibold text-ink">{label}</p>
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 text-body-sm">
          <KeyRound aria-hidden="true" className="size-4 text-mute" />
          {isSet ? 'Saved' : 'Not set'}
        </span>
        {readOnly ? null : (
          <Button
            variant="soft"
            size="sm"
            aria-label={`Replace ${label}`}
            onClick={() => {
              setReplacing(true);
            }}
          >
            Replace
          </Button>
        )}
      </div>
      <p className="text-meta text-mute">{hint}</p>
    </div>
  );
}
