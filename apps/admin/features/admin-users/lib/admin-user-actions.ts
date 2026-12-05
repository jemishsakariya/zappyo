import type { AdminUser } from '@zappyo/validation';

import type { ConfirmSpec } from '@/components/data-table';

import type { AdminUserAction } from '../api/admin-users.api';

/** One action an admin can take on another admin's account, with its question and its toast. */
export type AdminUserActionSpec = {
  action: AdminUserAction;
  /** The button text. */
  label: string;
  confirm: ConfirmSpec;
  /** The toast after it worked. */
  doneMessage: string;
  destructive: boolean;
};

/**
 * The actions the account offers, in the order the screen shows them (kyp/adminpanel/screens.md,
 * admin users). Nobody acts on their own account here: My account has their own tools. The API checks
 * every rule again, including "at least one active Super Admin remains".
 */
export function adminUserActionsFor(admin: AdminUser, isSelf: boolean): AdminUserActionSpec[] {
  if (isSelf) {
    return [];
  }
  const name = admin.displayName;
  const actions: AdminUserActionSpec[] = [];

  if (admin.status === 'INVITED') {
    actions.push({
      action: 'resend-invite',
      label: 'Send a new invite',
      confirm: {
        title: `Send a new invite to ${name}?`,
        description: `We email ${admin.email} a new link to set a password. The old link stops working.`,
        confirmLabel: 'Send invite',
      },
      doneMessage: `New invite sent to ${name}`,
      destructive: false,
    });
  }
  if (admin.status === 'ACTIVE') {
    actions.push({
      action: 'send-password-reset',
      label: 'Send a password reset link',
      confirm: {
        title: `Send a password reset link to ${name}?`,
        description: `We email ${admin.email} a link that works for 30 minutes. Their password keeps working until they set a new one.`,
        confirmLabel: 'Send link',
      },
      doneMessage: `Reset link sent to ${name}`,
      destructive: false,
    });
    actions.push({
      action: 'end-sessions',
      label: 'Sign out everywhere',
      confirm: {
        title: `Sign ${name} out everywhere?`,
        description:
          'They are signed out on every device at once and must sign in again. Use this for a lost or shared device.',
        confirmLabel: 'Sign out everywhere',
        tone: 'danger',
      },
      doneMessage: `${name} is signed out everywhere`,
      destructive: true,
    });
  }
  if (admin.isTwoFactorEnrolled) {
    actions.push({
      action: 'reset-totp',
      label: 'Reset two-factor',
      confirm: {
        title: `Reset two-factor of ${name}?`,
        description:
          'Two-factor is turned off and they are signed out. They sign in with their password and can turn two-factor on again on My account.',
        confirmLabel: 'Reset two-factor',
        tone: 'danger',
      },
      doneMessage: `Two-factor of ${name} is reset`,
      destructive: true,
    });
  }
  if (admin.isActive) {
    actions.push({
      action: 'disable',
      label: 'Disable',
      confirm: {
        title: `Disable ${name}?`,
        description:
          'They are signed out at once and cannot sign in until the account is enabled again. At least one active Super Admin must always remain.',
        confirmLabel: 'Disable admin',
        tone: 'danger',
      },
      doneMessage: `${name} is disabled`,
      destructive: true,
    });
  } else {
    actions.push({
      action: 'enable',
      label: 'Enable',
      confirm: {
        title: `Enable ${name}?`,
        description:
          admin.status === 'INVITED'
            ? 'Their invite link works again until it expires.'
            : 'They can sign in again with their password.',
        confirmLabel: 'Enable admin',
      },
      doneMessage: `${name} is enabled`,
      destructive: false,
    });
  }
  return actions;
}

/** "Super Admin, Game manager". */
export function rolesText(admin: AdminUser): string {
  return admin.roles.map((role) => role.name).join(', ');
}
