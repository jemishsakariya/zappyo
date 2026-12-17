'use client';

import type { DateRange } from '@zappyo/validation';
import { useId, useState, type JSX, type ReactNode } from 'react';

import { Field, Input, Select } from '@zappyo/ui';

import type { UrlDateRange } from '@/hooks/use-url-date-range';
import {
  DATE_RANGE_PRESETS,
  lastDaysRange,
  modeLabel,
  modeOf,
  rangeProblem,
  type DateRangeMode,
} from '@/lib/date-range';

type DateRangePickerProps = {
  /** The range in the URL, from `useUrlDateRange`. */
  state: UrlDateRange;
  /** Names the group for screen readers: "Report dates". */
  legend?: string | undefined;
  /** More controls in the same row (the ad reports' "Split by"). */
  children?: ReactNode;
};

const CUSTOM = 'custom';

/** The select's value of a mode. */
function modeValue(mode: DateRangeMode): string {
  return mode === 'custom' ? CUSTOM : String(mode);
}

/** The mode a select value names, or `null` for something else. */
function modeFromValue(value: string): DateRangeMode | null {
  if (value === CUSTOM) {
    return 'custom';
  }
  return DATE_RANGE_PRESETS.find((days) => String(days) === value) ?? null;
}

/**
 * The one date-range picker of the reports (P7-AD-01; kyp/adminpanel/ui-ux.md section 10): a preset (the
 * last 7, 30 or 90 days) or custom dates. The range lives in the URL. Dates being typed are kept here until
 * they make a range the API accepts (both dates, the start not after the end, at most 366 days); until
 * then the report keeps the last good range and the field says what is wrong.
 */
export function DateRangePicker({
  state,
  legend = 'Report dates',
  children,
}: DateRangePickerProps): JSX.Element {
  const { range, now, setRange } = state;
  const id = useId();
  const [draft, setDraft] = useState<DateRange>(range);
  const [mode, setMode] = useState<DateRangeMode>(() => modeOf(range, now));
  // The URL changed from outside (Back, a link): show its range. Our own changes already match.
  const [shown, setShown] = useState<DateRange>(range);
  if (shown.from !== range.from || shown.to !== range.to) {
    setShown(range);
    setDraft(range);
    setMode(modeOf(range, now));
  }
  const problem = rangeProblem(draft.from, draft.to);

  function changeDates(next: DateRange): void {
    setDraft(next);
    setMode('custom');
    if (rangeProblem(next.from, next.to) === null) {
      setShown(next);
      setRange(next);
    }
  }

  function changeMode(value: string): void {
    const next = modeFromValue(value);
    if (next === null) {
      return;
    }
    setMode(next);
    if (next !== 'custom') {
      const presetRange = lastDaysRange(now, next);
      setDraft(presetRange);
      setShown(presetRange);
      setRange(presetRange);
    }
  }

  return (
    <fieldset className="flex flex-wrap items-start gap-4">
      <legend className="sr-only">{legend}</legend>
      <Field htmlFor={`${id}-period`} label="Period">
        <Select
          id={`${id}-period`}
          value={modeValue(mode)}
          onChange={(event) => {
            changeMode(event.target.value);
          }}
        >
          {DATE_RANGE_PRESETS.map((days) => (
            <option key={days} value={String(days)}>
              {modeLabel(days)}
            </option>
          ))}
          <option value={CUSTOM}>{modeLabel('custom')}</option>
        </Select>
      </Field>
      <Field htmlFor={`${id}-from`} label="From" error={problem ?? undefined}>
        <Input
          id={`${id}-from`}
          type="date"
          value={draft.from}
          aria-invalid={problem === null ? undefined : true}
          onChange={(event) => {
            changeDates({ ...draft, from: event.target.value });
          }}
        />
      </Field>
      <Field htmlFor={`${id}-to`} label="To">
        <Input
          id={`${id}-to`}
          type="date"
          value={draft.to}
          aria-invalid={problem === null ? undefined : true}
          onChange={(event) => {
            changeDates({ ...draft, to: event.target.value });
          }}
        />
      </Field>
      {children}
    </fieldset>
  );
}
