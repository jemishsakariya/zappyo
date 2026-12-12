/*
 * Every admin route as a function (kyp/adminpanel/conventions.md section 8). Components call
 * `routes.login()` and never write a path by hand. Each phase adds the routes of its screens.
 */

/** Adds `?next=<path>` when there is a page to return to. */
function withNext(path: string, next: string | null | undefined): string {
  return next === null || next === undefined || next === '/'
    ? path
    : `${path}?next=${encodeURIComponent(next)}`;
}

/** The game editor's tabs, each its own route (kyp/adminpanel/screens.md, `/games/[gameId]/…`). */
export type GameEditorTab =
  'basic' | 'media' | 'configuration' | 'content' | 'publication' | 'builds';

export const routes = {
  dashboard: (): string => '/',
  login: (next?: string | null): string => withNext('/login', next),
  loginTwoFactor: (next?: string | null): string => withNext('/login/two-factor', next),
  forgotPassword: (): string => '/forgot-password',
  resetPassword: (): string => '/reset-password',
  account: (): string => '/account',
  accountTwoFactor: (): string => '/account/two-factor',
  noAccess: (): string => '/no-access',
  media: (): string => '/media',
  games: (): string => '/games',
  newGame: (): string => '/games/new',
  game: (gameId: string): string => `/games/${encodeURIComponent(gameId)}`,
  gameTab: (gameId: string, tab: GameEditorTab): string =>
    `/games/${encodeURIComponent(gameId)}/${tab}`,
  categories: (): string => '/categories',
  newCategory: (): string => '/categories/new',
  category: (categoryId: string): string => `/categories/${encodeURIComponent(categoryId)}`,
  tags: (): string => '/tags',
  adminUsers: (): string => '/system/admin-users',
  newAdminUser: (): string => '/system/admin-users/new',
  adminUser: (adminUserId: string): string =>
    `/system/admin-users/${encodeURIComponent(adminUserId)}`,
  roles: (): string => '/system/roles',
  newRole: (): string => '/system/roles/new',
  role: (roleId: string): string => `/system/roles/${encodeURIComponent(roleId)}`,
};
