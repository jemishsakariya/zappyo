'use client';

import { CircleSlash, FlaskConical } from 'lucide-react';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { cn } from '@zappyo/ui';

import { useCan } from '@/hooks/use-can';
import { routes } from '@/lib/routes';

import { useAdsStatus } from '../api/ads.queries';

const CHIP_CLASS =
  'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-pill px-2.5 text-meta font-semibold whitespace-nowrap no-underline';

type ChipProps = {
  label: string;
  icon: ReactNode;
  /** Where the setting is, for an admin who may open it; plain text otherwise. */
  href: string | null;
  /** Read on hover and by screen readers: what the chip means. */
  title: string;
  className: string;
};

function Chip({ label, icon, href, title, className }: ChipProps): JSX.Element {
  const classes = cn(CHIP_CLASS, className);
  if (href === null) {
    return (
      <span className={classes} title={title}>
        {icon}
        {label}
      </span>
    );
  }
  return (
    <Link href={href} className={classes} title={title}>
      {icon}
      {label}
    </Link>
  );
}

/**
 * The status chips of the top bar (P5-AD-01, kyp/adminpanel/ui-ux.md section 2): **Ads off** while the
 * emergency switch has removed every ad, **Test mode** while test ads replace the real ones. Every signed-in
 * admin sees them; each links to its setting for an admin who may open it. Nothing shows while the status
 * loads or when it cannot be read.
 */
export function AdsStatusChips(): JSX.Element | null {
  const status = useAdsStatus();
  const mayView = useCan('ads.view');
  const mayManage = useCan('ads.manage');
  if (status.data === undefined) {
    return null;
  }
  const { adsEnabled, testMode, offReason } = status.data;
  if (adsEnabled && !testMode) {
    return null;
  }
  return (
    <ul aria-label="Site status" className="flex items-center gap-1.5">
      {adsEnabled ? null : (
        <li>
          <Chip
            label="Ads off"
            icon={<CircleSlash aria-hidden="true" className="size-3.5" />}
            href={mayView ? routes.ads() : null}
            title={
              offReason === ''
                ? 'Every ad is off on the website.'
                : `Every ad is off on the website: ${offReason}`
            }
            className="bg-danger text-bg"
          />
        </li>
      )}
      {testMode ? (
        <li>
          <Chip
            label="Test mode"
            icon={<FlaskConical aria-hidden="true" className="size-3.5" />}
            href={mayManage ? routes.adRules() : null}
            title="The website shows test ads instead of real ones."
            className="bg-warning text-bg"
          />
        </li>
      ) : null}
    </ul>
  );
}
