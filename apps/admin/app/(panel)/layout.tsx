import type { JSX, ReactNode } from 'react';

import { PanelShell } from '@/components/layout/panel-shell';
import { PanelConfigProvider } from '@/components/providers/panel-config';
import { SessionProvider } from '@/components/providers/session-provider';
import { AdsStatusChips } from '@/features/ads';
import { PermissionChangeReload, SessionExpiry, UserMenu } from '@/features/auth';
import { MaintenanceChip } from '@/features/settings';
import { ThemeToggle } from '@/features/theme';
import { getEnv } from '@/lib/env';
import { requireAdminSession } from '@/services/session.server';

type PanelLayoutProps = {
  children: ReactNode;
};

/**
 * Everything behind sign-in. Guard layer 2 (kyp/adminpanel/roles-and-permissions.md section 5): the real
 * session from the API, or a redirect to sign-in or to the two-factor step the admin still needs. Then
 * the shell: sidebar, top bar with the Maintenance mode, Ads off and Test mode chips (while active), the theme toggle and the
 * user menu, and the page. A session that ends opens Sign in again; an action refused because the admin's
 * permissions changed loads the session again (`PermissionChangeReload`). The panel config gives client components the public addresses they need (the
 * media host).
 */
export default async function PanelLayout({ children }: PanelLayoutProps): Promise<JSX.Element> {
  const session = await requireAdminSession();
  return (
    <PanelConfigProvider
      config={{ mediaBaseUrl: getEnv().mediaBaseUrl, webOrigin: getEnv().webOrigin }}
    >
      <SessionProvider session={session}>
        <PanelShell
          topBarEnd={
            <>
              <MaintenanceChip />
              <AdsStatusChips />
              <ThemeToggle />
              <UserMenu />
            </>
          }
        >
          {children}
        </PanelShell>
        <SessionExpiry />
        <PermissionChangeReload />
      </SessionProvider>
    </PanelConfigProvider>
  );
}
