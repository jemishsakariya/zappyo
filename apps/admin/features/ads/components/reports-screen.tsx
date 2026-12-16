'use client';

import {
  AD_REPORT_BREAKDOWNS,
  AdReportBreakdownSchema,
  type AdReport,
  type AdReportBreakdown,
} from '@zappyo/validation';
import { ChartNoAxesColumn } from 'lucide-react';
import { useId, useState, type JSX } from 'react';

import { EmptyState, Field, Input, Select } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { PageHeader } from '@/components/layout/page-header';

import type { AdReportParams } from '../api/ads.api';
import { useAdReport } from '../api/ads.queries';
import { providerName } from '../lib/ad-labels';
import {
  BREAKDOWN_LABELS,
  lastDays,
  METRIC_COLUMNS,
  metricText,
  rangeProblem,
} from '../lib/report-format';

/** The exact words of the empty state while no provider reports (P5-AD-10). */
export const WAITING_FOR_PROVIDER_TEXT =
  'Revenue reports appear here after the ad provider approves the site and reporting is connected.';

/** The date range and the breakdown. A broken range keeps the last report and says what is wrong. */
function ReportFilters({
  applied,
  onApply,
}: {
  applied: AdReportParams;
  onApply: (params: AdReportParams) => void;
}): JSX.Element {
  const [draft, setDraft] = useState(applied);
  const id = useId();
  const problem = rangeProblem(draft.from, draft.to);

  function change(next: AdReportParams): void {
    setDraft(next);
    if (rangeProblem(next.from, next.to) === null) {
      onApply(next);
    }
  }

  return (
    <fieldset className="flex flex-wrap items-start gap-4">
      <legend className="sr-only">Report dates and breakdown</legend>
      <Field htmlFor={`${id}-from`} label="From" error={problem ?? undefined}>
        <Input
          id={`${id}-from`}
          type="date"
          value={draft.from}
          aria-invalid={problem === null ? undefined : true}
          onChange={(event) => {
            change({ ...draft, from: event.target.value });
          }}
        />
      </Field>
      <Field htmlFor={`${id}-to`} label="To">
        <Input
          id={`${id}-to`}
          type="date"
          value={draft.to}
          onChange={(event) => {
            change({ ...draft, to: event.target.value });
          }}
        />
      </Field>
      <Field htmlFor={`${id}-breakdown`} label="Split by">
        <Select
          id={`${id}-breakdown`}
          value={draft.breakdown}
          onChange={(event) => {
            const breakdown = AdReportBreakdownSchema.safeParse(event.target.value);
            if (breakdown.success) {
              change({ ...draft, breakdown: breakdown.data });
            }
          }}
        >
          {AD_REPORT_BREAKDOWNS.map((breakdown) => (
            <option key={breakdown} value={breakdown}>
              {BREAKDOWN_LABELS[breakdown]}
            </option>
          ))}
        </Select>
      </Field>
    </fieldset>
  );
}

/** The provider-reported numbers: the totals, then one row per day, placement, game, device or country. */
function ReportTables({ report }: { report: AdReport }): JSX.Element {
  const { currency } = report;
  const source = report.providers.map(providerName).join(', ');
  return (
    <div className="flex flex-col gap-6">
      <p className="text-body-sm font-semibold" data-testid="reported-by">
        Reported by {source === '' ? 'the ad providers' : source}
      </p>
      <section aria-labelledby="report-totals" className="flex flex-col gap-3">
        <h2 id="report-totals" className="text-h3 font-semibold">
          Totals
        </h2>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {METRIC_COLUMNS.map((column) => (
            <div key={column.id} className="rounded-md border border-line p-3">
              <dt className="text-meta text-mute">{column.label}</dt>
              <dd className="text-h3 font-semibold tabular-nums">
                {metricText(report.totals, column.id, currency)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="report-rows" className="flex flex-col gap-3">
        <h2 id="report-rows" className="text-h3 font-semibold">
          By {BREAKDOWN_LABELS[report.breakdown].toLowerCase()}
        </h2>
        {report.rows.length === 0 ? (
          <p className="text-body-sm text-mute">The providers reported nothing for these dates.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-body-sm">
              <caption className="sr-only">
                Report by {BREAKDOWN_LABELS[report.breakdown].toLowerCase()}
              </caption>
              <thead>
                <tr className="text-meta text-mute">
                  <th scope="col" className="py-1 text-start font-semibold">
                    {BREAKDOWN_LABELS[report.breakdown]}
                  </th>
                  {METRIC_COLUMNS.map((column) => (
                    <th key={column.id} scope="col" className="py-1 text-end font-semibold">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row) => (
                  <tr key={row.key} className="border-t border-line">
                    <th scope="row" className="py-2 text-start font-normal">
                      {row.key}
                    </th>
                    {METRIC_COLUMNS.map((column) => (
                      <td key={column.id} className="py-2 text-end tabular-nums">
                        {metricText(row, column.id, currency)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function ReportBody({ params }: { params: AdReportParams }): JSX.Element {
  const query = useAdReport(params);
  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the ad report">
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    return (
      <LoadErrorState
        subject="the ad report"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  }
  if (query.data.status === 'WAITING_FOR_PROVIDER_APPROVAL') {
    return (
      <EmptyState
        icon={<ChartNoAxesColumn />}
        title="No reports yet"
        description={WAITING_FOR_PROVIDER_TEXT}
        titleLevel={2}
      />
    );
  }
  return <ReportTables report={query.data} />;
}

const DEFAULT_BREAKDOWN: AdReportBreakdown = 'date';

/**
 * `/ads/reports` (P5-AD-10): what the ad providers report, never a number we made up. Our own counts of
 * ads shown come with the site analytics later and are never mixed in.
 */
export function AdReportsScreen(): JSX.Element {
  const [params, setParams] = useState(() => lastDays(new Date(), 28, DEFAULT_BREAKDOWN));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Ad reports"
        description="Earnings and ad numbers as each ad provider reports them. They arrive a day or so late."
      />
      <ReportFilters applied={params} onApply={setParams} />
      <ReportBody params={params} />
      <p className="text-meta text-mute">
        Only the providers’ own numbers show here. Zappyo’s own counts of ads shown come with the
        site analytics later, and the two are never added together.
      </p>
    </div>
  );
}
