'use client';

import { formatDate } from '@zappyo/utilities';
import { RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { toast } from '@/components/feedback/toast-store';

import { useReportStatus, useRunReportCheck } from '../api/reports.queries';

/** "16 Dec 2026, 14:05", or `null` before the first check. */
export function lastCheckedText(lastCheckedAt: string | null): string | null {
  if (lastCheckedAt === null) {
    return null;
  }
  return formatDate(lastCheckedAt, { locale: 'en-GB', timeStyle: 'short' });
}

/**
 * The bar above each SEO report (P4-AD-06, P4-AD-07): when the reports were last built, and "Check again",
 * which builds both now and waits for the result. The worker also builds them once a day.
 */
export function ReportCheckBar(): JSX.Element {
  const status = useReportStatus();
  const runCheck = useRunReportCheck();
  const [checking, setChecking] = useState(false);
  // Stops waiting for a check when the screen is left.
  const leaving = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    leaving.current = controller;
    return () => {
      controller.abort();
    };
  }, []);

  async function checkAgain(): Promise<void> {
    const signal = leaving.current?.signal;
    if (signal === undefined) {
      return;
    }
    setChecking(true);
    try {
      const finished = await runCheck(signal);
      if (finished) {
        toast.success('Check finished. The reports show what it found.');
      } else {
        toast.success('The check is taking a while. Come back later to see what it found.');
      }
    } catch (error) {
      if (!signal.aborted) {
        toast.error(error, 'The check could not be started.');
      }
    } finally {
      if (!signal.aborted) {
        setChecking(false);
      }
    }
  }

  let lastChecked = 'Checking when the reports were last built…';
  if (status.isError) {
    lastChecked = 'Could not read when the reports were last built.';
  } else if (status.data !== undefined) {
    const text = lastCheckedText(status.data.lastCheckedAt);
    lastChecked =
      text === null
        ? 'Not checked yet. The reports are built once a day.'
        : `Last checked ${text}. The reports are built once a day.`;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surf2 px-4 py-3">
      <p className="text-body-sm" data-testid="report-last-checked">
        {lastChecked}
      </p>
      <Button size="sm" onClick={() => void checkAgain()} disabled={checking}>
        <RefreshCw
          aria-hidden="true"
          className={checking ? 'motion-safe:animate-spin' : undefined}
        />
        {checking ? 'Checking…' : 'Check again'}
      </Button>
      <p role="status" className="sr-only">
        {checking ? 'Checking every public page. This can take a minute.' : ''}
      </p>
    </div>
  );
}
