'use client';

import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useEffect, useId, useRef, type JSX } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { z } from 'zod';

import { Button, errorId, IconButton, Input } from '@zappyo/ui';

import { SortableList } from '@/components/sortable';

import {
  MAX_INQUIRY_TYPES,
  keyFromLabel,
  newInquiryRowId,
  type ContactValues,
  type InquiryTypeRow,
} from '../lib/contact-settings';

/** The form value; anything else shows as an empty list. */
const RowsSchema = z
  .array(z.object({ rowId: z.string(), key: z.string(), label: z.string(), isSaved: z.boolean() }))
  .catch([]);

const MessageSchema = z.object({ message: z.string() });

/** The field's errors as react-hook-form keeps them: per row (`inquiryTypes.2.key`), or for the list. */
const RowErrorsSchema = z
  .array(
    z
      .object({ key: MessageSchema.optional(), label: MessageSchema.optional() })
      .optional()
      .nullable(),
  )
  .catch([]);

/** What to focus after the next change: a new row's label box, or the Add button after a Remove. */
type FocusAfter = { rowId: string } | 'add' | null;

/**
 * The contact form's inquiry types inside the Contact form settings (P6-AD-10): rows of a label and a key,
 * added, renamed, removed and reordered by drag, keyboard or the Move buttons. They save with the form. A
 * saved type keeps its key, as messages already sent point to it; a new type's key can be written once, or
 * is made from its label.
 */
export function InquiryTypesEditor(): JSX.Element {
  const id = useId();
  const { control } = useFormContext<ContactValues>();
  const { field, fieldState } = useController({ control, name: 'inquiryTypes' });
  const rows = RowsSchema.parse(field.value);
  const rowErrors = RowErrorsSchema.parse(fieldState.error);
  const listError = MessageSchema.safeParse(fieldState.error).data?.message;
  const focusAfter = useRef<FocusAfter>(null);
  const addArea = useRef<HTMLDivElement | null>(null);
  const isFull = rows.length >= MAX_INQUIRY_TYPES;
  const label = 'Inquiry types';
  const boxId = (row: InquiryTypeRow, part: 'key' | 'label'): string =>
    `${id}-${row.rowId}-${part}`;
  const rowName = (row: InquiryTypeRow): string =>
    `Inquiry type ${String(rows.findIndex((item) => item.rowId === row.rowId) + 1)}`;

  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === 'add') {
      addArea.current?.querySelector('button')?.focus();
    } else if (target !== null) {
      document.getElementById(`${id}-${target.rowId}-label`)?.focus();
    }
  });

  function change(next: InquiryTypeRow[]): void {
    field.onChange(next);
  }

  function edit(rowId: string, part: 'key' | 'label', text: string): void {
    change(rows.map((row) => (row.rowId === rowId ? { ...row, [part]: text } : row)));
  }

  function box(row: InquiryTypeRow, index: number, part: 'key' | 'label'): JSX.Element {
    const inputId = boxId(row, part);
    const error = rowErrors[index]?.[part]?.message;
    const isKey = part === 'key';
    return (
      <div className={isKey ? 'flex w-48 flex-col gap-1' : 'flex flex-1 flex-col gap-1'}>
        <label htmlFor={inputId} className="sr-only">
          {`${rowName(row)} ${isKey ? 'key' : 'label'}`}
        </label>
        <Input
          id={inputId}
          value={isKey ? row.key : row.label}
          placeholder={isKey ? keyFromLabel(row.label) || 'GENERAL' : 'General question'}
          autoComplete="off"
          className={isKey ? 'font-mono uppercase' : undefined}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : errorId(inputId)}
          onChange={(event) => {
            edit(row.rowId, part, event.currentTarget.value);
          }}
          onBlur={field.onBlur}
        />
        {error === undefined ? null : (
          <p id={errorId(inputId)} className="text-meta text-danger">
            {error}
          </p>
        )}
      </div>
    );
  }

  /** A saved type's key, as text: it does not change. */
  function savedKey(row: InquiryTypeRow, index: number): JSX.Element {
    const error = rowErrors[index]?.key?.message;
    return (
      <div className="flex w-48 flex-col gap-1 pt-2">
        <span className="font-mono text-meta break-all text-mute">
          <span className="sr-only">{`${rowName(row)} key: `}</span>
          {row.key}
        </span>
        {error === undefined ? null : <p className="text-meta text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-hint`}
      className="flex flex-col gap-2"
    >
      <span id={`${id}-label`} className="text-body-sm font-semibold text-ink">
        {label}
      </span>
      <p id={`${id}-hint`} className="text-meta text-mute">
        The choices of the contact form, in its order. A message keeps its type’s key: renaming a
        type changes the label on older messages too, and a removed type shows its key. A new type’s
        key is made from its label unless you write one: capital letters, digits and _.
      </p>
      {rows.length === 0 ? <p className="text-body-sm text-mute">No inquiry types.</p> : null}
      {rows.length > 0 ? (
        <>
          <div aria-hidden="true" className="flex gap-3 pl-12 text-meta text-mute">
            <span className="flex-1">Label</span>
            <span className="w-48">Key</span>
            <span className="w-30" />
          </div>
          <SortableList<InquiryTypeRow>
            label={label}
            items={rows}
            getId={(row) => row.rowId}
            getLabel={(row) => (row.label.trim() === '' ? rowName(row) : row.label)}
            onReorder={(orderedIds) => {
              const byId = new Map(rows.map((row) => [row.rowId, row]));
              change(orderedIds.flatMap((rowId) => byId.get(rowId) ?? []));
              return Promise.resolve();
            }}
            renderItem={(row, controls) => {
              const index = rows.findIndex((item) => item.rowId === row.rowId);
              const name = row.label.trim() === '' ? rowName(row) : row.label;
              return (
                <div className="flex flex-1 items-start gap-3">
                  {box(row, index, 'label')}
                  {row.isSaved ? savedKey(row, index) : box(row, index, 'key')}
                  <IconButton
                    aria-label={`Move ${name} up`}
                    disabled={controls.moveUp === null}
                    onClick={() => controls.moveUp?.()}
                  >
                    <ArrowUp />
                  </IconButton>
                  <IconButton
                    aria-label={`Move ${name} down`}
                    disabled={controls.moveDown === null}
                    onClick={() => controls.moveDown?.()}
                  >
                    <ArrowDown />
                  </IconButton>
                  <IconButton
                    aria-label={`Remove ${name}`}
                    disabled={rows.length === 1}
                    onClick={() => {
                      focusAfter.current = 'add';
                      change(rows.filter((item) => item.rowId !== row.rowId));
                    }}
                  >
                    <X />
                  </IconButton>
                </div>
              );
            }}
          />
        </>
      ) : null}
      <p className="text-meta text-mute">
        {rows.length} of {MAX_INQUIRY_TYPES}
      </p>
      {isFull ? null : (
        <div ref={addArea}>
          <Button
            type="button"
            size="sm"
            variant="soft"
            onClick={() => {
              const row: InquiryTypeRow = {
                rowId: newInquiryRowId(),
                key: '',
                label: '',
                isSaved: false,
              };
              focusAfter.current = { rowId: row.rowId };
              change([...rows, row]);
            }}
          >
            Add an inquiry type
          </Button>
        </div>
      )}
      {listError === undefined ? null : (
        <p role="alert" className="text-meta text-danger">
          {listError}
        </p>
      )}
    </div>
  );
}
