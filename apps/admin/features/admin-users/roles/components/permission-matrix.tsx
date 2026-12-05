'use client';

import type { PermissionKey } from '@zappyo/validation';
import { useId, type JSX } from 'react';
import { useController, useFormContext } from 'react-hook-form';

import { cn } from '@zappyo/ui';

import { permissionGroups } from '../lib/permission-groups';

const GROUPS = permissionGroups();

type PermissionMatrixProps = {
  /** The permissions ticked. */
  value: readonly PermissionKey[];
  /** Leave out for a matrix that only shows (the Super Admin role). */
  onChange?: ((next: PermissionKey[]) => void) | undefined;
  /** Permissions this admin may not change: shown, but cannot be ticked or unticked. */
  locked?: ReadonlySet<PermissionKey> | undefined;
  /** An error from the form, shown under the matrix. */
  error?: string | undefined;
};

/** Keeps the order of the shared list, so the saved list does not depend on the click order. */
function toggled(value: readonly PermissionKey[], key: PermissionKey): PermissionKey[] {
  const next = new Set(value);
  if (next.has(key)) {
    next.delete(key);
  } else {
    next.add(key);
  }
  return GROUPS.flatMap((group) => group.permissions.map((entry) => entry.key)).filter((each) =>
    next.has(each),
  );
}

/**
 * Every permission of the shared list, grouped by area (kyp/adminpanel/screens.md, roles). A permission
 * the admin does not hold is greyed out with a note: they can neither give it nor take it away.
 */
export function PermissionMatrix({
  value,
  onChange,
  locked = new Set(),
  error,
}: PermissionMatrixProps): JSX.Element {
  const baseId = useId();
  const noteId = `${baseId}-note`;
  const errorId = `${baseId}-error`;
  const ticked = new Set(value);
  const readOnly = onChange === undefined;
  const hasLocked = !readOnly && locked.size > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-2">
        {GROUPS.map((group) => {
          const count = group.permissions.filter(({ key }) => ticked.has(key)).length;
          return (
            <fieldset
              key={group.name}
              className="flex flex-col gap-2 rounded-md border border-line p-4"
              aria-describedby={error === undefined ? undefined : errorId}
            >
              <legend className="px-1 text-body-sm font-semibold text-ink">
                {group.name}{' '}
                <span className="font-normal text-mute">
                  ({count} of {group.permissions.length})
                </span>
              </legend>
              {group.permissions.map(({ key, description }) => {
                const isLocked = !readOnly && locked.has(key);
                return (
                  <label
                    key={key}
                    htmlFor={`${baseId}-${key}`}
                    className={cn(
                      'flex items-start gap-3 rounded-sm py-1 text-body-sm',
                      readOnly || isLocked ? 'cursor-default' : 'cursor-pointer',
                      isLocked ? 'text-mute' : 'text-ink',
                    )}
                  >
                    <input
                      id={`${baseId}-${key}`}
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0 accent-acc"
                      checked={ticked.has(key)}
                      disabled={readOnly || isLocked}
                      aria-describedby={isLocked ? noteId : undefined}
                      onChange={() => onChange?.(toggled(value, key))}
                    />
                    <span className="flex flex-col">
                      {description}
                      <span className="font-mono text-meta text-mute">{key}</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
          );
        })}
      </div>
      {hasLocked ? (
        <p id={noteId} className="text-meta text-mute">
          Greyed-out permissions are ones you do not hold, so you cannot give them or take them
          away.
        </p>
      ) : null}
      {error === undefined ? null : (
        <p id={errorId} role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** The matrix as a field of a role form: the form value `permissions`. */
export function PermissionMatrixField({
  locked,
}: {
  locked: ReadonlySet<PermissionKey>;
}): JSX.Element {
  const { control } = useFormContext<{ permissions: PermissionKey[] }>();
  const {
    field: { value, onChange },
    fieldState,
  } = useController({ control, name: 'permissions' });
  return (
    <PermissionMatrix
      value={value}
      onChange={onChange}
      locked={locked}
      error={fieldState.error?.message}
    />
  );
}
