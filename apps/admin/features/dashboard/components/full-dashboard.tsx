'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, type JSX } from 'react';

import { Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';

import { useDashboard } from '../api/dashboard.queries';
import { presetOf, RANGE_PARAMETER, rangeHref, rangeOfPreset } from '../lib/dashboard-range';
import { ActivitySection } from './dashboard-activity';
import { DashboardNumbers } from './dashboard-numbers';
import { OperationsSection } from './dashboard-operations';

/**
 * The dashboard's numbers at `/` (P2-AD-23, P7-AD-02), for admins with `dashboard.view`: the games and
 * builds, the activity and ad performance of the chosen days, and what is happening now (submissions, job
 * queues, storage, recent activity). One request answers all of them (`GET /dashboard`), so loading and a
 * failure are shown once; a part the admin may not see has no card, and a part that could not be read says
 * so in its card. The days are in the address (`?days=28`).
 */
export function FullDashboard(): JSX.Element {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const preset = presetOf(searchParams.get(RANGE_PARAMETER));
  // The dates are worked out once per preset, so the cache key stays the same while the page is open.
  const range = useMemo(() => rangeOfPreset(preset, new Date()), [preset]);
  const dashboard = useDashboard(range);

  if (dashboard.isPending) {
    return (
      <LoadingRegion label="Loading the dashboard">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-6 w-40 rounded-md" />
          <div className="grid gap-3 lg:grid-cols-3">
            <Skeleton className="h-56 rounded-lg" />
            <Skeleton className="h-56 rounded-lg" />
            <Skeleton className="h-56 rounded-lg" />
          </div>
        </div>
      </LoadingRegion>
    );
  }
  if (dashboard.isError) {
    return (
      <LoadErrorState
        subject="the dashboard"
        error={dashboard.error}
        onRetry={() => void dashboard.refetch()}
        titleLevel={2}
      />
    );
  }
  const retry = (): void => void dashboard.refetch();
  return (
    <div className="flex flex-col gap-6">
      <DashboardNumbers dashboard={dashboard.data} />
      <ActivitySection
        dashboard={dashboard.data}
        preset={preset}
        onPresetChange={(next) => {
          router.replace(rangeHref(pathname, searchParams.toString(), next));
        }}
        isUpdating={dashboard.isPlaceholderData}
        onRetry={retry}
      />
      <OperationsSection dashboard={dashboard.data} onRetry={retry} />
    </div>
  );
}
