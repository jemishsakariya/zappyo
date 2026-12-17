'use client';

import { Construction } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { useCan } from '@/hooks/use-can';
import { routes } from '@/lib/routes';

import { usePublicSettings } from '../api/public-settings.queries';

const CHIP_CLASS =
  'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-pill bg-info px-2.5 text-meta font-semibold whitespace-nowrap text-bg no-underline';
const CHIP_TITLE = 'The website shows the maintenance message to every visitor.';

/**
 * The top bar's **Maintenance mode** chip (P7-AD-07, kyp/adminpanel/ui-ux.md section 2): shown to every
 * signed-in admin while the website is in maintenance mode, linked to its setting for an admin who may
 * change it. Nothing shows while the settings load or when they cannot be read.
 */
export function MaintenanceChip(): JSX.Element | null {
  const settings = usePublicSettings();
  const mayManage = useCan('settings.manage');
  if (settings.data?.maintenance.isEnabled !== true) {
    return null;
  }
  const content = (
    <>
      <Construction aria-hidden="true" className="size-3.5" />
      Maintenance mode
    </>
  );
  if (!mayManage) {
    return (
      <span className={CHIP_CLASS} title={CHIP_TITLE}>
        {content}
      </span>
    );
  }
  return (
    <Link href={routes.settingsGroup('maintenance')} className={CHIP_CLASS} title={CHIP_TITLE}>
      {content}
    </Link>
  );
}
