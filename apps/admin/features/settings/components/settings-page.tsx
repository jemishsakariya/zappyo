'use client';

import type { JSX, ReactNode } from 'react';

import { PageHeader } from '@/components/layout/page-header';
import type { SettingsGroup } from '@/lib/routes';

import { SettingsNav } from './games-settings-screen';

/** The frame of every settings section: the page title, the sub-navigation and the section's forms. */
export function SettingsPage({
  current,
  children,
}: {
  current: SettingsGroup;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Settings for the whole website. Changes apply without a new release."
      />
      <SettingsNav current={current} />
      {children}
    </div>
  );
}
