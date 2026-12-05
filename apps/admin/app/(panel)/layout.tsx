import type { JSX, ReactNode } from 'react';

import { SessionProvider } from '@/components/providers/session-provider';
import { SessionExpiry, SignOutButton } from '@/features/auth';
import { requireAdminSession } from '@/services/session.server';

type PanelLayoutProps = {
  children: ReactNode;
};

/**
 * Everything behind sign-in. Guard layer 2 (kyp/adminpanel/roles-and-permissions.md section 5): the real
 * session from the API, or a redirect to sign-in or to the two-factor step the admin still needs. The top
 * bar here is the minimum until the layout shell (P1-AD-12).
 */
export default async function PanelLayout({ children }: PanelLayoutProps): Promise<JSX.Element> {
  const session = await requireAdminSession();
  return (
    <SessionProvider session={session}>
      <header className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 tablet:px-6">
        <p className="label-mono text-mute">Zappyo Admin</p>
        <div className="flex items-center gap-3">
          <p className="text-body-sm">{session.admin.displayName}</p>
          <SignOutButton />
        </div>
      </header>
      <main id="main" className="flex flex-col gap-6 p-4 tablet:p-6">
        {children}
      </main>
      <SessionExpiry />
    </SessionProvider>
  );
}
