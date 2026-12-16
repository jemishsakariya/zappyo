/**
 * The shared frame of every email: plain text plus a simple HTML version in the Zappyo colours. Email
 * clients do not read `oklch`, so the light-theme tokens of kyp/frontend/ui-ux-design-system.md are written
 * as hex: `--bg` #f6f3fc, `--ink` #221534, `--mute` #665e77, `--line` #e4def0, brand purple #6214b7.
 *
 * Every value goes through `escapeHtml` here, so a template passes plain text and never builds HTML itself.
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

/**
 * A value typed by someone else, made safe for a subject line: control characters and line breaks become
 * spaces, and it is cut to `maxLength` characters.
 */
export function oneLine(value: string, maxLength = 80): string {
  const flat = [...value]
    .map((character) => {
      const code = character.charCodeAt(0);
      return code < 0x20 || code === 0x7f ? ' ' : character;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > maxLength ? `${flat.slice(0, maxLength - 1)}…` : flat;
}

export interface EmailDetail {
  label: string;
  value: string;
}

export interface EmailLayout {
  subject: string;
  /** Plain sentences. */
  paragraphs: readonly string[];
  /** Label and value rows, for staff emails. */
  details?: readonly EmailDetail[];
  /** Someone's own words (a message, a reason), kept with its line breaks. */
  quote?: { label: string; text: string };
  button?: { label: string; url: string };
  footnote: string;
}

function textBlock(
  details: readonly EmailDetail[] | undefined,
  quote: EmailLayout['quote'],
): string[] {
  const lines: string[] = [];
  if (details !== undefined && details.length > 0) {
    lines.push('', ...details.map((detail) => `${detail.label}: ${detail.value}`));
  }
  if (quote !== undefined) {
    lines.push('', `${quote.label}:`, ...quote.text.split(/\r?\n/).map((line) => `> ${line}`));
  }
  return lines;
}

function htmlDetails(details: readonly EmailDetail[] | undefined): string {
  if (details === undefined || details.length === 0) {
    return '';
  }
  const rows = details
    .map(
      (detail) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#665e77;vertical-align:top;white-space:nowrap">${escapeHtml(detail.label)}</td><td style="padding:4px 0;vertical-align:top">${escapeHtml(detail.value)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" style="margin:0 0 16px;border-collapse:collapse;font-size:14px">${rows}</table>`;
}

function htmlQuote(quote: EmailLayout['quote']): string {
  if (quote === undefined) {
    return '';
  }
  const text = quote.text
    .split(/\r?\n/)
    .map((line) => escapeHtml(line))
    .join('<br>');
  return `<p style="margin:0 0 4px;font-size:14px;color:#665e77">${escapeHtml(quote.label)}</p>
      <div style="margin:0 0 16px;padding:12px 16px;border-left:4px solid #6214b7;background:#f6f3fc;line-height:1.5">${text}</div>`;
}

export function renderLayout({
  subject,
  paragraphs,
  details,
  quote,
  button,
  footnote,
}: EmailLayout): RenderedEmail {
  const text = [
    ...paragraphs,
    ...textBlock(details, quote),
    ...(button === undefined ? [] : ['', `${button.label}: ${button.url}`]),
    '',
    footnote,
    '',
    '— Zappyo',
  ].join('\n');
  const buttonHtml =
    button === undefined
      ? ''
      : `<p style="margin:24px 0">
        <a href="${escapeHtml(button.url)}" style="display:inline-block;background:#6214b7;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${escapeHtml(button.label)}</a>
      </p>`;
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f6f3fc;font-family:Arial,Helvetica,sans-serif;color:#221534">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px">
      <p style="margin:0 0 24px;font-size:22px;font-weight:bold;color:#6214b7">Zappyo</p>
      ${paragraphs.map((paragraph) => `<p style="margin:0 0 16px;line-height:1.5">${escapeHtml(paragraph)}</p>`).join('\n      ')}
      ${htmlDetails(details)}
      ${htmlQuote(quote)}
      ${buttonHtml}
      <p style="margin:0;font-size:13px;color:#665e77;line-height:1.5">${escapeHtml(footnote)}</p>
    </div>
  </body>
</html>`;
  return { subject: oneLine(subject, 150), text, html };
}
