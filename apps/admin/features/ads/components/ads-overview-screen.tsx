'use client';

import type { AdsOverview } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { useCan } from '@/hooks/use-can';
import { routes } from '@/lib/routes';

import { useAdsOverview } from '../api/ads.queries';
import { CONSENT_TOOL_LABELS } from '../lib/ad-labels';

import { EmergencySwitch } from './emergency-switch';

/** One fact of the overview: a title, the value and a link to where it is changed. */
function FactCard({
  title,
  children,
  link,
}: {
  title: string;
  children: ReactNode;
  link?: { href: string; label: string } | undefined;
}): JSX.Element {
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line bg-surf p-4">
      <h2 className="text-body-sm font-semibold text-mute">{title}</h2>
      <div className="flex flex-col gap-1 text-body">{children}</div>
      {link === undefined ? null : (
        <Link href={link.href} className="mt-auto text-body-sm">
          {link.label}
        </Link>
      )}
    </li>
  );
}

function OverviewBody({ overview }: { overview: AdsOverview }): JSX.Element {
  const mayManage = useCan('ads.manage');
  const { status, placements, providers } = overview;
  return (
    <>
      <ul aria-label="Advertising at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <FactCard title="Ads on the website">
          <StatusBadge kind="switch" status={status.adsEnabled ? 'ON' : 'OFF'} />
          {!status.adsEnabled && status.offReason !== '' ? (
            <p className="text-body-sm">Reason: {status.offReason}</p>
          ) : null}
        </FactCard>
        <FactCard
          title="Test mode"
          link={mayManage ? { href: routes.adRules(), label: 'Change in Ad rules' } : undefined}
        >
          <StatusBadge kind="switch" status={status.testMode ? 'ON' : 'OFF'} />
          <p className="text-body-sm text-mute">
            {status.testMode
              ? 'Every slot shows a test ad; no real ad is requested.'
              : 'Real ads show where providers are on.'}
          </p>
        </FactCard>
        <FactCard
          title="Consent"
          link={mayManage ? { href: routes.adConsent(), label: 'Consent settings' } : undefined}
        >
          <p>{CONSENT_TOOL_LABELS[overview.consentTool]}</p>
        </FactCard>
        <FactCard
          title="Placements"
          link={{ href: routes.adPlacements(), label: 'See the placements' }}
        >
          <p>
            {placements.enabled} of {placements.total} on
          </p>
          <p className="text-body-sm text-mute">
            {overview.runningCampaigns === 1
              ? '1 campaign running'
              : `${overview.runningCampaigns} campaigns running`}
          </p>
        </FactCard>
      </ul>

      <section aria-labelledby="providers-title" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="providers-title" className="text-title-small">
            Providers
          </h2>
          <Link href={routes.adProviders()} className="text-body-sm">
            See the providers
          </Link>
        </div>
        <ul className="grid gap-4 md:grid-cols-3">
          {providers.map((provider) => (
            <li
              key={provider.key}
              className="flex flex-col gap-2 rounded-lg border border-line bg-surf p-4"
            >
              <h3 className="text-body font-bold">{provider.name}</h3>
              <div className="flex flex-wrap gap-2">
                <StatusBadge kind="switch" status={provider.isEnabled ? 'ON' : 'OFF'} />
                <StatusBadge kind="adConnection" status={provider.connectionStatus} />
              </div>
              {provider.needsApproval ? (
                <p className="text-meta text-mute">
                  Needs approval: real ads show only after Google approves the site.
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {mayManage ? <EmergencySwitch status={status} /> : null}
    </>
  );
}

/**
 * `/ads` (P5-AD-01): which providers are on, test mode, the consent tool, the placement and campaign
 * counts, and the emergency switch for `ads.manage`. The panel shows no ad itself: to see one, open the
 * website.
 */
export function AdsOverviewScreen(): JSX.Element {
  const query = useAdsOverview();
  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the advertising overview">
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the advertising overview"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  } else {
    body = <OverviewBody overview={query.data} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Advertising"
        description="Ads on the website and in games. The admin panel never shows an ad: open the website to see one."
      />
      {body}
    </div>
  );
}
