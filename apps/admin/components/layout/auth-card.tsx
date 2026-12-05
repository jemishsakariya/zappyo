import type { JSX, ReactNode } from 'react';

type AuthCardProps = {
  children: ReactNode;
};

/**
 * The one centred card of the sign-in screens and the two-factor setup wizard. It shows nothing about the
 * system: no version, no hint about which accounts exist (kyp/adminpanel/security.md section 3).
 */
export function AuthCard({ children }: AuthCardProps): JSX.Element {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center p-4 tablet:p-6">
      <div className="flex w-full max-w-100 flex-col gap-6 rounded-xl bg-surf p-6 tablet:p-8">
        <p className="label-mono text-mute">Zappyo Admin</p>
        {children}
      </div>
    </main>
  );
}
