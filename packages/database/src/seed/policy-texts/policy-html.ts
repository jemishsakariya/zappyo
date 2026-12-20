/**
 * Small builders for the HTML of the seeded policy pages (P4-BE-12, P8-BE-19), so each page file reads as
 * its text. The output uses only the rich-text tags the sanitiser keeps (`h2`, `h3`, `p`, `ul`, `li`,
 * `table`, `a`, `strong`), written exactly as the sanitiser writes them, so saving a page in the admin
 * panel changes nothing the editor did not change (`apps/api/src/modules/pages/policy-pages.test.ts`).
 *
 * The text passed in is HTML written in this folder, never user input.
 */

/** One seeded page: what `seedPolicyPages` stores. */
export interface PolicyPage {
  slug: string;
  title: string;
  /** A page with legal weight (kyp/security.md section 6): publishing it asks for confirmation. */
  needsLegalReview: boolean;
  contentHtml: string;
}

/** A page from its blocks, one block per line. */
export function policyPage(
  slug: string,
  title: string,
  needsLegalReview: boolean,
  blocks: readonly string[],
): PolicyPage {
  return { slug, title, needsLegalReview, contentHtml: blocks.join('\n') };
}

/** A section heading (the page title is the `h1`). */
export function heading(text: string): string {
  return `<h2>${text}</h2>`;
}

/** A heading inside a section. */
export function subheading(text: string): string {
  return `<h3>${text}</h3>`;
}

/** One paragraph. */
export function paragraph(html: string): string {
  return `<p>${html}</p>`;
}

/** A bulleted list. */
export function list(items: readonly string[]): string {
  return `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
}

/** A table with a header row. */
export function table(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const headerRow = `<tr>${headers.map((cell) => `<th>${cell}</th>`).join('')}</tr>`;
  const bodyRows = rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`);
  return `<table><thead>${headerRow}</thead><tbody>${bodyRows.join('')}</tbody></table>`;
}

/** A link to a page of our own site, such as `/cookie-policy`. */
export function pageLink(path: string, text: string): string {
  return `<a href="${path}">${text}</a>`;
}

/** A link to another site, with the `rel` the sanitiser gives every outside link. */
export function outsideLink(url: string, text: string): string {
  return `<a href="${url}" rel="noopener nofollow">${text}</a>`;
}
