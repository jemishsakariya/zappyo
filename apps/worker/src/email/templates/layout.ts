/**
 * The shared frame of every email: plain text plus a simple HTML version in the Zappyo colours. Email
 * clients do not read `oklch`, so the light-theme tokens of kyp/frontend/ui-ux-design-system.md are written
 * as hex: `--bg` #f6f3fc, `--ink` #221534, `--mute` #665e77, brand purple #6214b7.
 */

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** `2026-12-08T10:00:00.000Z` → `8 December 2026 at 10:00 UTC`. */
export function formatUtc(iso: string): string {
  const formatted = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(new Date(iso));
  return `${formatted} UTC`;
}

export function renderLayout({
  subject,
  paragraphs,
  button,
  footnote,
}: {
  subject: string;
  /** Plain sentences; escaped for HTML here. */
  paragraphs: readonly string[];
  button: { label: string; url: string };
  footnote: string;
}): RenderedEmail {
  const text = [
    ...paragraphs,
    '',
    `${button.label}: ${button.url}`,
    '',
    footnote,
    '',
    '— Zappyo',
  ].join('\n');
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f6f3fc;font-family:Arial,Helvetica,sans-serif;color:#221534">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px">
      <p style="margin:0 0 24px;font-size:22px;font-weight:bold;color:#6214b7">Zappyo</p>
      ${paragraphs.map((paragraph) => `<p style="margin:0 0 16px;line-height:1.5">${escapeHtml(paragraph)}</p>`).join('\n      ')}
      <p style="margin:24px 0">
        <a href="${escapeHtml(button.url)}" style="display:inline-block;background:#6214b7;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${escapeHtml(button.label)}</a>
      </p>
      <p style="margin:0;font-size:13px;color:#665e77;line-height:1.5">${escapeHtml(footnote)}</p>
    </div>
  </body>
</html>`;
  return { subject, text, html };
}
