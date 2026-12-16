/**
 * The ad report (P5-BE-10): numbers the providers reported themselves (`ad_reporting_snapshots`), summed
 * over the query's dates and filters and split by one breakdown, with the derived values
 * (`adReportMetrics`) calculated from the stored counts.
 *
 * Rules:
 * - Only provider reports fill the table (P5-BE-11, blocked until approval); we never invent a number.
 * - While no report has ever been stored the answer is `WAITING_FOR_PROVIDER_APPROVAL` with zero totals.
 *   Once reports exist, a query that matches none is `READY` with zero totals.
 * - `currency` is the reports' currency when they share one, otherwise `null`.
 */
import type { DatabaseClient } from '@zappyo/database';
import {
  AdProviderKeySchema,
  adReportMetrics,
  type AdReport,
  type AdReportQuery,
} from '@zappyo/validation';

import type { AdsRepository, ReportSumRow } from './ads.repository.js';

export interface AdReportsService {
  report(query: AdReportQuery): Promise<AdReport>;
}

/** Stored counts fit in a JavaScript number long before they could reach 2^53. */
function countsOf(row: Omit<ReportSumRow, 'key'>) {
  return {
    adRequests: Number(row.adRequests),
    impressions: Number(row.impressions),
    clicks: Number(row.clicks),
    estimatedEarningsMicros: Number(row.earnings),
  };
}

export function createAdReportsService({
  database,
  repository,
}: {
  database: DatabaseClient;
  repository: AdsRepository;
}): AdReportsService {
  return {
    async report(query) {
      const [hasAny, rows, facts] = await Promise.all([
        repository.hasAnySnapshot(database),
        repository.sumSnapshots(database, query),
        repository.snapshotFacts(database, query),
      ]);
      const total = rows.reduce(
        (sum, row) => ({
          adRequests: sum.adRequests + row.adRequests,
          impressions: sum.impressions + row.impressions,
          clicks: sum.clicks + row.clicks,
          earnings: sum.earnings + row.earnings,
        }),
        { adRequests: 0n, impressions: 0n, clicks: 0n, earnings: 0n },
      );
      const currencies = [...new Set(facts.map((fact) => fact.currency))];
      const providers = [...new Set(facts.map((fact) => fact.provider))].flatMap((provider) => {
        const parsed = AdProviderKeySchema.safeParse(provider);
        return parsed.success ? [parsed.data] : [];
      });
      return {
        status: hasAny ? 'READY' : 'WAITING_FOR_PROVIDER_APPROVAL',
        providers,
        currency: currencies.length === 1 ? (currencies[0] ?? null) : null,
        breakdown: query.breakdown,
        totals: adReportMetrics(countsOf(total)),
        rows: rows.map((row) => ({ key: row.key, ...adReportMetrics(countsOf(row)) })),
      };
    },
  };
}
