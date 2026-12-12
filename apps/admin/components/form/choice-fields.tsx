'use client';

import type { JSX } from 'react';
import { Controller, useFormContext, type FieldValues } from 'react-hook-form';

import { Field, Select, cn, errorId, hintId } from '@zappyo/ui';

import { labelText, useField, type BaseFieldProps } from './use-field';

export type FieldOption = { value: string; label: string };

type SelectFieldProps<Values extends FieldValues> = BaseFieldProps<Values> & {
  options: readonly FieldOption[];
  /** The first, empty choice ("Choose a category"). Picking it sets the value to `null`. */
  emptyLabel?: string | undefined;
};

/** One choice from a short list: a native select, which works with every keyboard and phone. */
export function SelectField<Values extends FieldValues>({
  name,
  label,
  hint,
  required,
  readOnly,
  className,
  options,
  emptyLabel,
}: SelectFieldProps<Values>): JSX.Element {
  const { register } = useFormContext<Values>();
  const { id, messageProps, ariaProps } = useField<Values>(name, hint);
  return (
    <Field htmlFor={id} label={labelText(label, required)} className={className} {...messageProps}>
      <Select
        id={id}
        disabled={readOnly}
        aria-required={required === true ? true : undefined}
        {...ariaProps}
        {...register(name, {
          setValueAs: (value: unknown) => (value === '' ? null : value),
        })}
      >
        {emptyLabel === undefined ? null : <option value="">{emptyLabel}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

const CHECKBOX_CLASS = 'size-4 shrink-0 accent-acc disabled:cursor-not-allowed';

/**
 * Several choices from a short list (roles, platforms): a group of checkboxes under one legend. The value
 * is the array of the chosen option values, in the order of the options.
 */
export function MultiSelectField<Values extends FieldValues>({
  name,
  label,
  hint,
  required,
  readOnly,
  className,
  options,
}: BaseFieldProps<Values> & { options: readonly FieldOption[] }): JSX.Element {
  const { control } = useFormContext<Values>();
  const { id, error, messageProps, ariaProps } = useField<Values>(name, hint);
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => {
        const current: unknown = field.value;
        const chosen = new Set<string>(Array.isArray(current) ? current.map(String) : []);
        return (
          <fieldset
            id={id}
            tabIndex={-1}
            className={cn('flex flex-col gap-2 outline-none', className)}
            aria-describedby={ariaProps['aria-describedby']}
            aria-invalid={ariaProps['aria-invalid']}
          >
            <legend className="mb-1.5 text-body-sm font-semibold text-ink">
              {labelText(label, required)}
            </legend>
            <div className="flex flex-col gap-2 sm:grid sm:grid-cols-2">
              {options.map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-body-sm">
                  <input
                    type="checkbox"
                    className={CHECKBOX_CLASS}
                    checked={chosen.has(option.value)}
                    disabled={readOnly}
                    onBlur={field.onBlur}
                    onChange={(event) => {
                      const next = new Set(chosen);
                      if (event.target.checked) {
                        next.add(option.value);
                      } else {
                        next.delete(option.value);
                      }
                      field.onChange(
                        options.map((item) => item.value).filter((value) => next.has(value)),
                      );
                    }}
                  />
                  {option.label}
                </label>
              ))}
            </div>
            <FieldMessage id={id} error={error} hint={messageProps.hint} />
          </fieldset>
        );
      }}
    />
  );
}

/** A choice with a line of help under its label ("ZIP upload" — "One ZIP of an exported game."). */
export type RadioOption = FieldOption & { hint?: string | undefined };

/**
 * One choice from a few that each need a line of explanation: a group of radio buttons under one legend.
 * The arrow keys move between them, as in every native radio group.
 */
export function RadioField<Values extends FieldValues>({
  name,
  label,
  hint,
  required,
  readOnly,
  className,
  options,
}: BaseFieldProps<Values> & { options: readonly RadioOption[] }): JSX.Element {
  const { register } = useFormContext<Values>();
  const { id, error, messageProps, ariaProps } = useField<Values>(name, hint);
  return (
    <fieldset
      id={id}
      tabIndex={-1}
      className={cn('flex flex-col gap-2 outline-none', className)}
      aria-describedby={ariaProps['aria-describedby']}
      aria-invalid={ariaProps['aria-invalid']}
    >
      <legend className="mb-1.5 text-body-sm font-semibold text-ink">
        {labelText(label, required)}
      </legend>
      {options.map((option) => {
        const optionId = `${id}-${option.value}`;
        // The name is the label alone; the line of help is its description.
        const nameId = `${optionId}-name`;
        return (
          <label
            key={option.value}
            htmlFor={optionId}
            className="flex items-start gap-3 rounded-md border border-line p-3 text-body-sm has-checked:border-acc has-checked:bg-surf2"
          >
            <input
              id={optionId}
              type="radio"
              value={option.value}
              className="mt-0.5 size-4 shrink-0 accent-acc disabled:cursor-not-allowed"
              disabled={readOnly}
              aria-labelledby={nameId}
              aria-describedby={option.hint === undefined ? undefined : hintId(optionId)}
              {...register(name)}
            />
            <span className="flex flex-col gap-0.5">
              <span id={nameId} className="font-semibold text-ink">
                {option.label}
              </span>
              {option.hint === undefined ? null : (
                <span id={hintId(optionId)} className="text-meta text-mute">
                  {option.hint}
                </span>
              )}
            </span>
          </label>
        );
      })}
      <FieldMessage id={id} error={error} hint={messageProps.hint} />
    </fieldset>
  );
}

/** One yes-or-no choice with its label beside the box ("Featured on the home page"). */
export function CheckboxField<Values extends FieldValues>({
  name,
  label,
  hint,
  readOnly,
  className,
}: Omit<BaseFieldProps<Values>, 'required'>): JSX.Element {
  const { register } = useFormContext<Values>();
  const { id, error, messageProps, ariaProps } = useField<Values>(name, hint);
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="flex items-center gap-2 text-body-sm">
        <input
          id={id}
          type="checkbox"
          className={CHECKBOX_CLASS}
          disabled={readOnly}
          {...ariaProps}
          {...register(name)}
        />
        {label}
      </label>
      <FieldMessage id={id} error={error} hint={messageProps.hint} />
    </div>
  );
}

/**
 * An on/off setting that takes effect when the form is saved ("Show ads"): a switch with its label beside
 * it. Screen readers hear "switch, on" or "switch, off".
 */
export function SwitchField<Values extends FieldValues>({
  name,
  label,
  hint,
  readOnly,
  className,
}: Omit<BaseFieldProps<Values>, 'required'>): JSX.Element {
  const { control } = useFormContext<Values>();
  const { id, error, messageProps, ariaProps } = useField<Values>(name, hint);
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => {
        const isOn = field.value === true;
        return (
          <div className={cn('flex flex-col gap-1.5', className)}>
            <div className="flex items-center gap-3">
              <button
                id={id}
                ref={field.ref}
                type="button"
                role="switch"
                aria-checked={isOn}
                disabled={readOnly}
                onBlur={field.onBlur}
                onClick={() => {
                  field.onChange(!isOn);
                }}
                className={cn(
                  'relative inline-flex h-6 w-10 shrink-0 items-center rounded-pill transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc disabled:cursor-not-allowed disabled:opacity-50',
                  isOn ? 'bg-acc' : 'bg-mute',
                )}
                {...ariaProps}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-4.5 rounded-pill bg-bg transition-transform motion-reduce:transition-none',
                    isOn ? 'translate-x-5' : 'translate-x-0.75',
                  )}
                />
              </button>
              <label htmlFor={id} className="text-body-sm">
                {label}
              </label>
            </div>
            <FieldMessage id={id} error={error} hint={messageProps.hint} />
          </div>
        );
      }}
    />
  );
}

/** The error or hint under a field that does not use `<Field>` (its label is beside the control). */
function FieldMessage({
  id,
  error,
  hint,
}: {
  id: string;
  error: string | undefined;
  hint: string | undefined;
}): JSX.Element | null {
  if (error !== undefined) {
    return (
      <p id={errorId(id)} className="text-meta text-danger">
        {error}
      </p>
    );
  }
  if (hint !== undefined) {
    return (
      <p id={hintId(id)} className="text-meta text-mute">
        {hint}
      </p>
    );
  }
  return null;
}
