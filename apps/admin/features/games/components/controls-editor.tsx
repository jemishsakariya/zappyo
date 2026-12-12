'use client';

import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useEffect, useId, useRef, type JSX } from 'react';
import { useController, useFormContext, type FieldValues, type Path } from 'react-hook-form';
import { z } from 'zod';

import { Button, errorId, IconButton, Input } from '@zappyo/ui';

import { SortableList } from '@/components/sortable';

import { MAX_CONTROLS, newRowId, type ControlRow } from '../lib/game-content';

/** A form value that is a list of rows. Anything else shows as an empty list. */
const RowsSchema = z
  .array(z.object({ rowId: z.string(), key: z.string(), action: z.string() }))
  .catch([]);

const MessageSchema = z.object({ message: z.string() });

/**
 * The field's errors as react-hook-form keeps them: one entry per row with an error (`controls.2.key`),
 * or a message for the whole list.
 */
const RowErrorsSchema = z
  .array(
    z
      .object({ key: MessageSchema.optional(), action: MessageSchema.optional() })
      .optional()
      .nullable(),
  )
  .catch([]);

type ControlsEditorProps<Values extends FieldValues> = {
  name: Path<Values>;
  label: string;
  hint?: string | undefined;
  readOnly?: boolean | undefined;
};

/** What to focus after the next change: a new row's key box, or the Add button after a Remove. */
type FocusAfter = { rowId: string } | 'add' | null;

/**
 * The game's controls inside an `AppForm` (P2-AD-15): rows of a key and what it does, added, edited,
 * removed and reordered by drag, keyboard or the Move buttons. The rows save with the form; an empty row is
 * left out. Read only, the list shows as text.
 */
export function ControlsEditor<Values extends FieldValues>({
  name,
  label,
  hint,
  readOnly = false,
}: ControlsEditorProps<Values>): JSX.Element {
  const id = useId();
  const { control } = useFormContext<Values>();
  const { field, fieldState } = useController({ control, name });
  const rowErrors = RowErrorsSchema.parse(fieldState.error);
  const rows = RowsSchema.parse(field.value);
  const focusAfter = useRef<FocusAfter>(null);
  const addArea = useRef<HTMLDivElement | null>(null);
  const listError = MessageSchema.safeParse(fieldState.error).data?.message;
  const isFull = rows.length >= MAX_CONTROLS;
  const inputId = (row: ControlRow, part: 'key' | 'action'): string => `${id}-${row.rowId}-${part}`;
  const rowName = (row: ControlRow): string =>
    `Control ${String(rows.findIndex((item) => item.rowId === row.rowId) + 1)}`;

  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === 'add') {
      addArea.current?.querySelector('button')?.focus();
    } else if (target !== null) {
      document.getElementById(`${id}-${target.rowId}-key`)?.focus();
    }
  });

  function change(next: ControlRow[]): void {
    field.onChange(next);
  }

  function edit(rowId: string, part: 'key' | 'action', text: string): void {
    change(rows.map((row) => (row.rowId === rowId ? { ...row, [part]: text } : row)));
  }

  function errorOf(index: number, part: 'key' | 'action'): string | undefined {
    return rowErrors[index]?.[part]?.message;
  }

  function box(row: ControlRow, index: number, part: 'key' | 'action'): JSX.Element {
    const boxId = inputId(row, part);
    const error = errorOf(index, part);
    return (
      <div className={part === 'key' ? 'flex w-40 flex-col gap-1' : 'flex flex-1 flex-col gap-1'}>
        <label htmlFor={boxId} className="sr-only">
          {`${rowName(row)} ${part}`}
        </label>
        <Input
          id={boxId}
          value={part === 'key' ? row.key : row.action}
          placeholder={part === 'key' ? 'Space' : 'Jump'}
          autoComplete="off"
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : errorId(boxId)}
          onChange={(event) => {
            edit(row.rowId, part, event.currentTarget.value);
          }}
          onBlur={field.onBlur}
        />
        {error === undefined ? null : (
          <p id={errorId(boxId)} className="text-meta text-danger">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={hint === undefined ? undefined : `${id}-hint`}
      className="flex flex-col gap-2"
    >
      <span id={`${id}-label`} className="text-body-sm font-semibold text-ink">
        {label}
      </span>
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className="text-meta text-mute">
          {hint}
        </p>
      )}
      {rows.length === 0 ? <p className="text-body-sm text-mute">No controls yet.</p> : null}
      {rows.length > 0 && readOnly ? (
        <ul aria-label={label} className="flex flex-col gap-1">
          {rows.map((row) => (
            <li key={row.rowId} className="flex gap-3 text-body-sm">
              <span className="w-40 font-semibold">{row.key}</span>
              <span>{row.action}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {rows.length > 0 && !readOnly ? (
        <>
          <div aria-hidden="true" className="flex gap-3 pl-12 text-meta text-mute">
            <span className="w-40">Key</span>
            <span>What it does</span>
          </div>
          <SortableList<ControlRow>
            label={label}
            items={rows}
            getId={(row) => row.rowId}
            getLabel={rowName}
            onReorder={(orderedIds) => {
              const byId = new Map(rows.map((row) => [row.rowId, row]));
              change(orderedIds.flatMap((rowId) => byId.get(rowId) ?? []));
              return Promise.resolve();
            }}
            renderItem={(row, controls) => {
              const index = rows.findIndex((item) => item.rowId === row.rowId);
              const name = rowName(row);
              return (
                <div className="flex flex-1 items-start gap-3">
                  {box(row, index, 'key')}
                  {box(row, index, 'action')}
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
      {readOnly ? null : (
        <p className="text-meta text-mute">
          {rows.length} of {MAX_CONTROLS}
        </p>
      )}
      {readOnly || isFull ? null : (
        <div ref={addArea}>
          <Button
            type="button"
            size="sm"
            variant="soft"
            onClick={() => {
              const row: ControlRow = { rowId: newRowId(), key: '', action: '' };
              focusAfter.current = { rowId: row.rowId };
              change([...rows, row]);
            }}
          >
            Add a control
          </Button>
        </div>
      )}
      {listError === undefined ? null : <p className="text-meta text-danger">{listError}</p>}
    </div>
  );
}
