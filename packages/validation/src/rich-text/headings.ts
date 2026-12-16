/**
 * Heading anchors (decision 0025 point 6). A blog post's table of contents links to its headings; the API
 * builds the table on save and the website gives each heading the same `id` when it renders the post. Both
 * read the cleaned HTML with `headingsOf` and name anchors with `headingAnchor`, so the links always land.
 *
 * Only `h2`–`h4` count (the page owns `h1`), in document order; a heading with no text gets no anchor.
 */

export type HeadingLevel = 2 | 3 | 4;

export interface RichTextHeading {
  level: HeadingLevel;
  /** The heading's plain text. */
  text: string;
  /** Unique within the document. */
  anchor: string;
}

const ANCHOR_MAX_LENGTH = 60;
const FALLBACK_ANCHOR = 'section';

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Text from a piece of HTML: tags dropped, character references read, white space folded. */
export function plainTextOfHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name: string) => {
      const lower = name.toLowerCase();
      if (lower.startsWith('#')) {
        const code = lower.startsWith('#x')
          ? Number.parseInt(lower.slice(2), 16)
          : Number.parseInt(lower.slice(1), 10);
        return Number.isInteger(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : ' ';
      }
      return NAMED_ENTITIES[lower] ?? whole;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The anchor for a heading: lowercase ASCII letters and digits with single hyphens, at most 60 characters,
 * `section` when nothing is left. With `taken`, a name already used gets `-2`, `-3`… and the result is added
 * to `taken`, so one set gives every heading of a document a different anchor.
 */
export function headingAnchor(text: string, taken?: Set<string>): string {
  const base =
    text
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+/, '')
      .slice(0, ANCHOR_MAX_LENGTH)
      .replace(/-+$/, '') || FALLBACK_ANCHOR;
  if (taken === undefined) {
    return base;
  }
  let anchor = base;
  for (let number = 2; taken.has(anchor); number += 1) {
    anchor = `${base}-${String(number)}`;
  }
  taken.add(anchor);
  return anchor;
}

/** The `h2`–`h4` headings of cleaned rich text, in order, each with its unique anchor. */
export function headingsOf(html: string): RichTextHeading[] {
  const taken = new Set<string>();
  const headings: RichTextHeading[] = [];
  for (const match of html.matchAll(/<h([234])(?:\s[^>]*)?>([\s\S]*?)<\/h\1\s*>/gi)) {
    const level = Number(match[1]);
    const text = plainTextOfHtml(match[2] ?? '');
    if (text === '' || (level !== 2 && level !== 3 && level !== 4)) {
      continue;
    }
    headings.push({ level, text, anchor: headingAnchor(text, taken) });
  }
  return headings;
}
