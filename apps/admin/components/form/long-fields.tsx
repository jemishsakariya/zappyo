'use client';

import { createSlug } from '@zappyo/utilities';
import { useEffect, useState, useSyncExternalStore, type JSX } from 'react';
import {
  Controller,
  useController,
  useFormContext,
  useWatch,
  type FieldValues,
  type Path,
} from 'react-hook-form';

import { Button, Field, Input, Textarea, cn } from '@zappyo/ui';

import { fromLocalInputValue, toLocalInputValue } from './form-helpers';
import { labelText, useField, type BaseFieldProps } from './use-field';

type TextareaFieldProps<Values extends FieldValues> = BaseFieldProps<Values> & {
  rows?: number | undefined;
  /**
   * A length the text should stay within (a meta description): a counter shows how many characters are
   * used. It is advice; the schema decides what is allowed.
   */
  recommendedLength?: number | undefined;
};

/** Several lines of plain text, with a character counter when a length is recommended. */
export function TextareaField<Values extends FieldValues>({
  name,
  label,
  hint,
  required,
  readOnly,
  className,
  rows = 4,
  recommendedLength,
}: TextareaFieldProps<Values>): JSX.Element {
  const { register, control } = useFormContext<Values>();
  const { id, messageProps, ariaProps } = useField<Values>(name, hint);
  const value: unknown = useWatch({ control, name });
  const used = typeof value === 'string' ? value.length : 0;
  return (
    <Field htmlFor={id} label={labelText(label, required)} className={className} {...messageProps}>
      <Textarea
        id={id}
        rows={rows}
        readOnly={readOnly}
        aria-required={required === true ? true : undefined}
        {...ariaProps}
        {...register(name)}
      />
      {recommendedLength === undefined ? null : (
        <p
          className={cn(
            'self-end text-meta tabular-nums',
            used > recommendedLength ? 'text-warning' : 'text-mute',
          )}
        >
          {used} of {recommendedLength} characters
        </p>
      )}
    </Field>
  );
}

const noChange = (): (() => void) => () => undefined;

/** The admin's time zone, read in the browser only (the server's may differ). */
function useTimeZone(): string {
  return useSyncExternalStore(
    noChange,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => '',
  );
}

/**
 * A date and time ("Publish at"), typed in the admin's own time zone and kept as the ISO time the API
 * takes. An empty field is `null`.
 */
export function DateTimeField<Values extends FieldValues>({
  name,
  label,
  hint,
  required,
  readOnly,
  className,
}: BaseFieldProps<Values>): JSX.Element {
  const { control } = useFormContext<Values>();
  const timeZone = useTimeZone();
  const zoneHint = timeZone === '' ? undefined : `Your time zone: ${timeZone}.`;
  const fullHint = [hint, zoneHint].filter((part) => part !== undefined).join(' ');
  const { id, messageProps, ariaProps } = useField<Values>(
    name,
    fullHint === '' ? undefined : fullHint,
  );
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Field
          htmlFor={id}
          label={labelText(label, required)}
          className={className}
          {...messageProps}
        >
          <Input
            id={id}
            ref={field.ref}
            type="datetime-local"
            readOnly={readOnly}
            aria-required={required === true ? true : undefined}
            value={toLocalInputValue(typeof field.value === 'string' ? field.value : null)}
            onBlur={field.onBlur}
            onChange={(event) => {
              field.onChange(fromLocalInputValue(event.target.value));
            }}
            {...ariaProps}
          />
        </Field>
      )}
    />
  );
}

type SlugFieldProps<Values extends FieldValues> = BaseFieldProps<Values> & {
  /** The title the slug is made from, until the admin edits the slug by hand. */
  sourceName: Path<Values>;
  /** Shown before the field: the start of the public address, such as `/games/`. */
  prefix?: string | undefined;
  /**
   * The item is live: a changed slug shows that saving moves it to a new address and links to the old one
   * stop working (until Phase 4 makes slug changes redirect).
   */
  isPublished?: boolean | undefined;
};

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * The address part of a page (kyp/adminpanel/conventions.md section 3, rule 6). It follows the title until
 * the admin types in it; "Make from the title" goes back to following.
 */
export function SlugField<Values extends FieldValues>({
  name,
  label,
  hint,
  required,
  readOnly,
  className,
  sourceName,
  prefix,
  isPublished,
}: SlugFieldProps<Values>): JSX.Element {
  const { control, getValues } = useFormContext<Values>();
  const {
    field: { value, onChange, onBlur, ref: attachInput },
    fieldState,
  } = useController({ control, name });
  const { id, messageProps, ariaProps } = useField<Values>(name, hint);
  const made = createSlug(textOf(useWatch({ control, name: sourceName })));
  const slug = textOf(value);
  // A new item, or one whose slug is still the one made from its title, follows the title.
  const [follows, setFollows] = useState(() => {
    const saved = textOf(getValues(name));
    return saved === '' || saved === createSlug(textOf(getValues(sourceName)));
  });

  useEffect(() => {
    if (follows && readOnly !== true && made !== slug) {
      onChange(made);
    }
  }, [follows, readOnly, made, slug, onChange]);

  return (
    <Field htmlFor={id} label={labelText(label, required)} className={className} {...messageProps}>
      <div className="flex items-center gap-2">
        {prefix === undefined ? null : (
          <span className="shrink-0 font-mono text-meta text-mute">{prefix}</span>
        )}
        <Input
          id={id}
          ref={attachInput}
          name={name}
          value={slug}
          readOnly={readOnly}
          spellCheck={false}
          autoCapitalize="none"
          aria-required={required === true ? true : undefined}
          className="font-mono"
          onBlur={onBlur}
          onChange={(event) => {
            setFollows(false);
            onChange(event.target.value);
          }}
          {...ariaProps}
        />
        {follows || readOnly === true ? null : (
          <Button
            variant="soft"
            size="sm"
            className="shrink-0"
            onClick={() => {
              setFollows(true);
            }}
          >
            Make from the title
          </Button>
        )}
      </div>
      {isPublished === true && fieldState.isDirty ? (
        <p className="text-meta text-warning">
          This is live on the website. Saving a new slug moves it to a new address, and links to the
          old address stop working.
        </p>
      ) : null}
    </Field>
  );
}
