'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import {
  FormProvider,
  useForm,
  type DefaultValues,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form';
import type { z } from 'zod';

import { cn } from '@zappyo/ui';

import { StaleUpdateDialog } from '@/components/feedback/stale-update-dialog';
import { toast } from '@/components/feedback/toast-store';
import { useUnsavedGuard } from '@/hooks/use-unsaved-guard';
import { isApiError } from '@/services/api-error';

import { FormActionBar } from './form-action-bar';
import { FormErrorBanner } from './form-error-banner';
import {
  applyServerErrors,
  changedFields,
  changesAsText,
  SaveCancelledError,
  type ChangedField,
  type ValueText,
} from './form-helpers';

/**
 * A form for a shared schema (decision 0006): React Hook Form with the Zod resolver. Errors show after a
 * field is left, and on every change after the first save attempt.
 */
export function useAppForm<Input extends FieldValues, Output extends FieldValues>(
  schema: z.ZodType<Output, Input>,
  defaultValues: DefaultValues<Input>,
): UseFormReturn<Input, unknown, Output> {
  return useForm<Input, unknown, Output>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: 'onTouched',
  });
}

type AppFormProps<Input extends FieldValues, Output extends FieldValues> = {
  form: UseFormReturn<Input, unknown, Output>;
  /** The form's name for screen readers: "Category". */
  label: string;
  /**
   * Saves. Return the saved values (with the new `updatedAt`) and the form resets to them; return nothing
   * and it resets to what was sent. Throw `SaveCancelledError` when the admin declined a confirm: the
   * changes stay.
   */
  onSave: (values: Output) => Promise<Input | undefined | void>;
  saveLabel?: string | undefined;
  /** The toast after saving: short and past tense, "Category saved". */
  savedMessage?: string | undefined;
  /** Where Cancel goes; asked first when there are unsaved changes. No Cancel without it. */
  onCancel?: (() => void) | undefined;
  /** Field labels for the "your changes" list of the stale-update dialog. */
  fieldLabels?: Readonly<Record<string, string>> | undefined;
  /** Writes a value for that list when `readableValue` cannot (ids that need names). */
  valueText?: ValueText | undefined;
  /**
   * Loads the latest version after a stale update and resets the form to it. Without it the page is
   * loaded again.
   */
  onReloadLatest?: (() => void | Promise<void>) | undefined;
  /**
   * Shown to an admin who may not change it (conventions.md section 3, rule 9): no Save bar, and
   * `Ctrl/Cmd + S` does nothing. The fields take their own `readOnly`.
   */
  readOnly?: boolean | undefined;
  children: ReactNode;
  className?: string | undefined;
};

/**
 * The one form pattern of the admin panel (kyp/adminpanel/conventions.md section 3, decision AD-0004):
 * the same save feedback everywhere, server field errors on their fields, an error banner with the request
 * id for anything else, the unsaved-changes guard, the stale-update dialog on `409 STALE_UPDATE`, and
 * `Ctrl/Cmd + S` to save.
 */
export function AppForm<Input extends FieldValues, Output extends FieldValues>({
  form,
  label,
  onSave,
  saveLabel = 'Save',
  savedMessage = 'Saved',
  onCancel,
  fieldLabels = {},
  valueText,
  onReloadLatest,
  readOnly = false,
  children,
  className,
}: AppFormProps<Input, Output>): JSX.Element {
  const [failure, setFailure] = useState<unknown>(null);
  const [staleChanges, setStaleChanges] = useState<ChangedField[] | null>(null);
  const { isDirty, isSubmitting } = form.formState;
  const guard = useUnsavedGuard(isDirty);

  const submit = form.handleSubmit(async (values) => {
    setFailure(null);
    try {
      const saved = await onSave(values);
      form.reset(saved ?? form.getValues());
      toast.success(savedMessage);
    } catch (error) {
      if (error instanceof SaveCancelledError) {
        return;
      }
      if (isApiError(error, 'STALE_UPDATE')) {
        setStaleChanges(changedFields(form, fieldLabels, valueText));
        return;
      }
      if (isApiError(error, 'VALIDATION_ERROR') && applyServerErrors(form, error.details)) {
        return;
      }
      setFailure(error);
    }
  });

  // Ctrl/Cmd + S saves (kyp/adminpanel/ui-ux.md section 8) and never opens the browser's "Save page".
  const latestSubmit = useRef(submit);
  useEffect(() => {
    latestSubmit.current = submit;
  });
  const { formState } = form;
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 's') {
        return;
      }
      event.preventDefault();
      if (!readOnly && formState.isDirty && !formState.isSubmitting) {
        void latestSubmit.current();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [formState, readOnly]);

  async function reloadLatest(): Promise<void> {
    guard.release();
    if (onReloadLatest === undefined) {
      window.location.reload();
      return;
    }
    form.reset();
    await onReloadLatest();
    setFailure(null);
    setStaleChanges(null);
  }

  return (
    <FormProvider {...form}>
      <form
        noValidate
        aria-label={label}
        onSubmit={(event) => void submit(event)}
        className={cn('flex max-w-220 flex-col gap-6', className)}
      >
        {failure === null ? null : <FormErrorBanner error={failure} />}
        {children}
        {readOnly ? null : (
          <FormActionBar
            isDirty={isDirty}
            isSaving={isSubmitting}
            saveLabel={saveLabel}
            onCancel={
              onCancel === undefined
                ? undefined
                : () => {
                    if (guard.confirmLeave()) {
                      onCancel();
                    }
                  }
            }
          />
        )}
      </form>
      <StaleUpdateDialog
        open={staleChanges !== null}
        changes={staleChanges ?? []}
        onCopy={() => navigator.clipboard.writeText(changesAsText(staleChanges ?? []))}
        onReload={reloadLatest}
      />
    </FormProvider>
  );
}
