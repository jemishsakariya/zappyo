'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useState, type JSX } from 'react';
import { useFormContext, type FieldValues } from 'react-hook-form';

import { Field, IconButton, Input } from '@zappyo/ui';

import { CharacterCount } from './character-count';
import { labelText, useField, type BaseFieldProps } from './use-field';

type TextFieldProps<Values extends FieldValues> = BaseFieldProps<Values> & {
  /** `date` gives the browser's date picker; its value is `YYYY-MM-DD`, or empty. */
  type?: 'text' | 'email' | 'url' | 'date' | undefined;
  autoComplete?: string | undefined;
  placeholder?: string | undefined;
  /** A length the text should stay within (a meta title): a counter shows how much is used. Advice only. */
  recommendedLength?: number | undefined;
};

/** A one-line text field, with a character counter when a length is recommended. */
export function TextField<Values extends FieldValues>({
  name,
  label,
  hint,
  required,
  readOnly,
  className,
  type = 'text',
  autoComplete,
  placeholder,
  recommendedLength,
}: TextFieldProps<Values>): JSX.Element {
  const { register } = useFormContext<Values>();
  const { id, messageProps, ariaProps } = useField<Values>(name, hint);
  return (
    <Field htmlFor={id} label={labelText(label, required)} className={className} {...messageProps}>
      <Input
        id={id}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        readOnly={readOnly}
        aria-required={required === true ? true : undefined}
        {...ariaProps}
        {...register(name)}
      />
      {recommendedLength === undefined ? null : (
        <CharacterCount<Values> name={name} recommendedLength={recommendedLength} />
      )}
    </Field>
  );
}

type NumberFieldProps<Values extends FieldValues> = BaseFieldProps<Values> & {
  min?: number | undefined;
  max?: number | undefined;
  step?: number | 'any' | undefined;
};

/** A number. An empty field is `null`, so an optional number can be cleared. */
export function NumberField<Values extends FieldValues>({
  name,
  label,
  hint,
  required,
  readOnly,
  className,
  min,
  max,
  step,
}: NumberFieldProps<Values>): JSX.Element {
  const { register } = useFormContext<Values>();
  const { id, messageProps, ariaProps } = useField<Values>(name, hint);
  return (
    <Field htmlFor={id} label={labelText(label, required)} className={className} {...messageProps}>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        readOnly={readOnly}
        aria-required={required === true ? true : undefined}
        className="tabular-nums"
        {...ariaProps}
        {...register(name, {
          setValueAs: (value: unknown) => (value === '' || value === null ? null : Number(value)),
        })}
      />
    </Field>
  );
}

/**
 * A secret such as an API key: hidden like a password, with Show and Hide. The browser does not offer to
 * save it or fill it in.
 */
export function SecretField<Values extends FieldValues>({
  name,
  label,
  hint,
  required,
  readOnly,
  className,
}: BaseFieldProps<Values>): JSX.Element {
  const { register } = useFormContext<Values>();
  const { id, messageProps, ariaProps } = useField<Values>(name, hint);
  const [visible, setVisible] = useState(false);
  return (
    <Field htmlFor={id} label={labelText(label, required)} className={className} {...messageProps}>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete="off"
          spellCheck={false}
          readOnly={readOnly}
          aria-required={required === true ? true : undefined}
          className="font-mono"
          data-1p-ignore=""
          {...ariaProps}
          {...register(name)}
        />
        <IconButton
          type="button"
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          aria-pressed={visible}
          onClick={() => {
            setVisible((shown) => !shown);
          }}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </IconButton>
      </div>
    </Field>
  );
}
