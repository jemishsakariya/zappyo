/**
 * The dark theme's colours (`@zappyo/ui` tokens.css, ui-ux-design-system.md section 3) as plain values, for
 * the one page that cannot load the site's stylesheet: the maintenance page the proxy writes itself
 * (`lib/maintenance-page.ts`). Keep them equal to the `[data-theme='dark']` values.
 */
export const MAINTENANCE_PAGE_COLORS = {
  /** `--bg` */
  background: 'oklch(0.17 0.04 300)',
  /** `--surf` */
  surface: 'oklch(0.22 0.05 300)',
  /** `--line` */
  line: 'oklch(0.31 0.05 300)',
  /** `--ink` */
  ink: 'oklch(0.97 0.008 300)',
  /** `--mute` */
  mute: 'oklch(0.76 0.03 300)',
} as const;
