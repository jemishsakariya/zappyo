'use client';

import { missingProviderFields, type AdminAdProvider } from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import { PlugZap, Settings2 } from 'lucide-react';
import Link from 'next/link';
import { useId, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { Switch } from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { useCan } from '@/hooks/use-can';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import { useAdProviders, useSaveAdProvider, useTestAdProviderConnection } from '../api/ads.queries';
import { FORMAT_SHORT_LABELS } from '../lib/ad-labels';
import { missingFieldsMessage } from '../lib/provider-form';

function checkedAtText(iso: string | null): string {
  if (iso === null) {
    return 'Never checked.';
  }
  return `Checked ${formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso}.`;
}

/** One provider: its state, its last check and, for `ads.manage`, its switch, check and settings. */
function ProviderCard({ provider }: { provider: AdminAdProvider }): JSX.Element {
  const mayManage = useCan('ads.manage');
  const save = useSaveAdProvider();
  const check = useTestAdProviderConnection();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const titleId = useId();
  const switchId = useId();
  const missing = missingProviderFields(provider.key, provider.publicConfig);

  async function toggle(next: boolean): Promise<void> {
    setRefusal(null);
    if (next && missing.length > 0) {
      setRefusal(missingFieldsMessage(provider.key, missing));
      return;
    }
    setBusy(true);
    try {
      await save(provider.id, { isEnabled: next, updatedAt: provider.updatedAt });
      toast.success(`${provider.name} turned ${next ? 'on' : 'off'}. ${WEBSITE_UPDATE_NOTE}`);
    } catch (error) {
      toast.error(error);
    } finally {
      setBusy(false);
    }
  }

  async function runCheck(): Promise<void> {
    try {
      const result = await check.mutateAsync(provider.id);
      toast.success(`${provider.name} checked: ${result.connectionMessage}`);
    } catch (error) {
      toast.error(error);
    }
  }

  return (
    <li
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-lg border border-line bg-surf p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-title-small">
            {provider.name}
          </h2>
          <p className="text-meta text-mute">
            {provider.formats.map((format) => FORMAT_SHORT_LABELS[format]).join(', ')} ads
          </p>
        </div>
        {mayManage ? (
          <div className="flex items-center gap-2">
            <Switch
              id={switchId}
              checked={provider.isEnabled}
              disabled={busy}
              onCheckedChange={(next) => void toggle(next)}
            />
            <label htmlFor={switchId} className="text-body-sm">
              Turned on
            </label>
          </div>
        ) : (
          <StatusBadge kind="switch" status={provider.isEnabled ? 'ON' : 'OFF'} />
        )}
      </div>

      {refusal === null ? null : (
        <p role="alert" className="text-body-sm text-danger">
          {refusal}
        </p>
      )}

      {provider.needsApproval ? (
        <p className="rounded-md bg-surf2 px-3 py-2 text-body-sm">
          <strong>Needs approval.</strong> Real ads show only after Google approves the site. Until
          then, use test mode to see where they go.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 text-body-sm">
        <StatusBadge kind="adConnection" status={provider.connectionStatus} />
        <span className="text-mute">
          {provider.connectionMessage === '' ? '' : `${provider.connectionMessage} `}
          {checkedAtText(provider.lastCheckedAt)}
        </span>
      </div>

      {missing.length > 0 && !provider.isEnabled && refusal === null ? (
        <p className="text-body-sm text-mute">{missingFieldsMessage(provider.key, missing)}</p>
      ) : null}

      {mayManage ? (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="soft" size="sm">
            <Link href={routes.adProvider(provider.id)} aria-label={`Settings of ${provider.name}`}>
              <Settings2 aria-hidden="true" />
              Settings
            </Link>
          </Button>
          <Button
            variant="soft"
            size="sm"
            disabled={check.isPending}
            onClick={() => void runCheck()}
            aria-label={`Check configuration of ${provider.name}`}
          >
            <PlugZap aria-hidden="true" />
            {check.isPending ? 'Checking…' : 'Check configuration'}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/**
 * `/ads/providers` (P5-AD-02): the three providers of decision 0027 (AdSense display, H5 Games Ads and our
 * own promotions), each with its switch, its last configuration check and the "Needs approval" note.
 * Their ids are set on each provider's settings page.
 */
export function AdProvidersScreen(): JSX.Element {
  const query = useAdProviders();
  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the ad providers">
        <FormSkeleton fields={3} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the ad providers"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  } else {
    body = (
      <ul aria-label="Ad providers" className="grid gap-4 lg:grid-cols-3">
        {query.data.map((provider) => (
          <ProviderCard key={provider.id} provider={provider} />
        ))}
      </ul>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Ad providers"
        description="Who fills the ad places: Google’s networks, or our own promotions and sponsors. A provider shows ads only while it is on."
      />
      {body}
    </div>
  );
}
