'use client';

import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import type { BulkAction } from './types';

type BulkBarProps<Row> = {
  rows: readonly Row[];
  actions: readonly BulkAction<Row>[];
  onRun: (action: BulkAction<Row>, trigger: HTMLElement) => void;
  onClear: () => void;
};

/**
 * Shown above the table while rows are selected (kyp/adminpanel/ui-ux.md section 4):
 * "3 selected · Publish · Hide · Delete". Selection covers the current page only.
 */
export function BulkBar<Row>({ rows, actions, onRun, onClear }: BulkBarProps<Row>): JSX.Element {
  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surf2 px-3 py-2"
    >
      <p aria-live="polite" className="mr-2 text-body-sm font-bold">
        {rows.length} selected
      </p>
      {actions.map((action) => (
        <Button
          key={action.label}
          size="md"
          variant={action.destructive === true ? 'danger' : 'soft'}
          className={action.destructive === true ? undefined : 'bg-surf'}
          onClick={(event) => {
            onRun(action, event.currentTarget);
          }}
        >
          {action.label}
        </Button>
      ))}
      <button
        type="button"
        onClick={onClear}
        className="ml-auto cursor-pointer px-2 text-meta font-semibold text-acc underline underline-offset-2"
      >
        Clear selection
      </button>
    </div>
  );
}
