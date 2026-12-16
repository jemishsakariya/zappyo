'use client';

import type { JSX } from 'react';

import { useReportGame } from './report-game-provider';

/**
 * "Report a problem" at the end of the game's info panel (ui-ux-design-system.md 7.4): opens the report
 * dialog with no reason chosen. Nothing outside the game page's `ReportGameProvider`.
 */
export function ReportProblemButton(): JSX.Element | null {
  const report = useReportGame();
  if (report === null) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={() => {
        report.openReport();
      }}
      className="inline-flex cursor-pointer items-center text-meta-sm text-acc hover:text-acc-hi hover:underline pointer-coarse:min-h-11"
    >
      Report a problem
    </button>
  );
}
