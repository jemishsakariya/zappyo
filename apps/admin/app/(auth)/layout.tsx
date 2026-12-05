import type { JSX, ReactNode } from 'react';

type AuthLayoutProps = {
  children: ReactNode;
};

/**
 * The screens for people who are not signed in: one centred card. They show nothing about the system: no
 * version, no hint about which accounts exist (kyp/adminpanel/security.md section 3).
 */
export default function AuthLayout({ children }: AuthLayoutProps): JSX.Element {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center p-4 tablet:p-6">
      <div className="flex w-full max-w-100 flex-col gap-6 rounded-xl bg-surf p-6 tablet:p-8">
        <p className="label-mono text-mute">Zappyo Admin</p>
        {children}
      </div>
    </main>
  );
}
