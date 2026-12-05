'use client';

import type { AdminUser } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { toast } from '@/components/feedback/toast-store';
import { routes } from '@/lib/routes';

import { useAdminUserAction } from '../api/admin-users.queries';
import { adminUserActionsFor } from '../lib/admin-user-actions';

type AdminUserActionsProps = {
  admin: AdminUser;
  isSelf: boolean;
};

/**
 * The account actions of the edit screen, each behind a confirm dialog. A refusal from the API (the last
 * Super Admin, an admin with more permissions) shows in the dialog, which stays open.
 */
export function AdminUserActions({ admin, isSelf }: AdminUserActionsProps): JSX.Element {
  const runAction = useAdminUserAction();
  const actions = adminUserActionsFor(admin, isSelf);

  return (
    <section
      aria-labelledby="admin-user-actions-title"
      className="flex max-w-220 flex-col gap-4 rounded-lg border border-line bg-surf p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id="admin-user-actions-title" className="text-title-card">
          Account
        </h2>
        {isSelf ? (
          <p className="text-body-sm text-mute">
            This is your own account. Change your password, sessions and two-factor on{' '}
            <Link href={routes.account()}>My account</Link>.
          </p>
        ) : (
          <p className="text-body-sm text-mute">
            {admin.isTwoFactorEnrolled
              ? 'Two-factor is on for this admin.'
              : 'Two-factor is off for this admin. They can turn it on on their own My account page.'}
          </p>
        )}
      </div>
      {actions.length === 0 ? null : (
        <div className="flex flex-wrap gap-2">
          {actions.map((spec) => (
            <ConfirmDialog
              key={spec.action}
              trigger={
                <Button size="sm" className={spec.destructive ? 'text-danger' : undefined}>
                  {spec.label}
                </Button>
              }
              title={spec.confirm.title}
              description={spec.confirm.description}
              confirmLabel={spec.confirm.confirmLabel}
              tone={spec.confirm.tone ?? 'default'}
              onConfirm={async () => {
                await runAction.mutateAsync({ adminUserId: admin.id, action: spec.action });
                toast.success(spec.doneMessage);
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
