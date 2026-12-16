'use client';

import type { JSX } from 'react';

import { cn } from '@zappyo/ui';

import { useConsent } from './consent-provider';

/** Looks like the footer's links; 44px tall on touch screens. */
const COOKIE_SETTINGS_CLASS =
  'inline-flex cursor-pointer items-center text-body-sm text-acc hover:text-acc-hi hover:underline pointer-coarse:min-h-11';

type CookieSettingsButtonProps = {
  readonly className?: string;
};

/**
 * The footer's "Cookie settings" control (decision 0027 point 7): a fixed control after the admin's footer
 * links that opens the consent tool again. Not drawn while no tool is chosen.
 */
export function CookieSettingsButton({ className }: CookieSettingsButtonProps): JSX.Element | null {
  const { tool, openSettings } = useConsent();
  if (tool === 'NONE') {
    return null;
  }
  return (
    <button type="button" className={cn(COOKIE_SETTINGS_CLASS, className)} onClick={openSettings}>
      Cookie settings
    </button>
  );
}
