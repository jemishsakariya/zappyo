/*
 * The one outcome callback of every slot and ad break (P5-FE-04): the registry calls it once per fill or
 * break. Our own analytics client comes in Phase 7 (P7-FE-03); until then it receives the reports and
 * sends nothing.
 */
import type { AdOutcomeReport } from '@zappyo/ad-providers';

/** Receives each outcome. Sends nothing yet. */
export function reportAdOutcome(report: AdOutcomeReport): void {
  void report;
}
