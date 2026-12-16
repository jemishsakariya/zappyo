/**
 * The page visitors see while maintenance mode is on (kyp/frontend/routing-and-rendering.md section 8). The
 * proxy writes it itself, so it needs no data, no render and no stylesheet: the root layout would read the
 * API, which is closed. It shows the built-in logo, the admin's message and the dark theme's colours.
 * Kept free of server-only imports, like `security-headers.ts`.
 */
import { MAINTENANCE_PAGE_COLORS as COLORS } from './tokens/maintenance-colors';

/** The built-in logo (`public/brand`), which the proxy lets through while maintenance is on. */
export const MAINTENANCE_LOGO_PATH = '/brand/zappyo-logo.webp';

/** Shown when the admin left the message empty. */
export const DEFAULT_MAINTENANCE_MESSAGE =
  'We are making a few improvements. Please come back in a few minutes.';

export interface MaintenancePageInput {
  readonly siteName: string;
  /** The admin's message from the maintenance settings; empty for the default one. */
  readonly message: string;
  /** The request's CSP nonce, for the page's one `<style>`. */
  readonly nonce: string;
}

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Text made safe to put between tags or in a double-quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

function pageStyle(): string {
  return [
    `html{color-scheme:dark;background:${COLORS.background};color:${COLORS.ink}}`,
    'body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
    'main{box-sizing:border-box;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px}',
    `section{max-width:520px;padding:32px;border-radius:24px;background:${COLORS.surface};border:1px solid ${COLORS.line};text-align:center}`,
    'img{display:block;width:126px;height:56px;margin:0 auto 20px;object-fit:contain}',
    'h1{margin:0 0 12px;font-size:28px;line-height:1.2}',
    `p{margin:0;font-size:16px;line-height:1.5;color:${COLORS.mute}}`,
  ].join('');
}

/** The whole HTML document of the maintenance page. Every value from the settings is escaped. */
export function maintenancePageHtml({ siteName, message, nonce }: MaintenancePageInput): string {
  const name = escapeHtml(siteName);
  const text = escapeHtml(message.trim() === '' ? DEFAULT_MAINTENANCE_MESSAGE : message.trim());
  return [
    '<!DOCTYPE html>',
    '<html lang="en" data-theme="dark">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>Down for maintenance | ${name}</title>`,
    `<style nonce="${escapeHtml(nonce)}">${pageStyle()}</style>`,
    '</head>',
    '<body>',
    '<main>',
    '<section>',
    `<img src="${MAINTENANCE_LOGO_PATH}" alt="${name}" width="126" height="56">`,
    '<h1>We’ll be right back</h1>',
    `<p>${text}</p>`,
    '</section>',
    '</main>',
    '</body>',
    '</html>',
  ].join('\n');
}
