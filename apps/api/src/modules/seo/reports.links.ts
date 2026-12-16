/**
 * Reads the links to this site out of stored HTML (P4-BE-05). Content HTML is sanitised on save, so links
 * are `<a href="…">` with the address in quotes. A link counts as one to this site when it is a path
 * (`/games/x`) or a full address on one of the site's own origins (the website's origin and the SEO
 * settings' canonical origin). The path is returned without its query and fragment, and without a trailing
 * slash, as `publicPaths` writes paths.
 */

const ANCHOR_HREF = /<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  quot: '"',
  '#39': "'",
  lt: '<',
  gt: '>',
};

function decodeEntities(value: string): string {
  return value.replace(/&(amp|quot|#39|lt|gt);/g, (_whole, name: string) => ENTITIES[name] ?? '');
}

/** The origin of an address in lower case, or `null` when it is not an `http(s)` address. */
export function originOf(address: string): string | null {
  try {
    const url = new URL(address);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin.toLowerCase() : null;
  } catch {
    return null;
  }
}

function withoutQueryAndTrailingSlash(path: string): string {
  const end = path.search(/[?#]/);
  const bare = end === -1 ? path : path.slice(0, end);
  return bare.length > 1 ? bare.replace(/\/+$/, '') || '/' : bare;
}

/** The path a link leads to on this site, or `null` when it leads elsewhere (or nowhere). */
export function ownSitePathOf(href: string, ownOrigins: ReadonlySet<string>): string | null {
  const address = decodeEntities(href).trim();
  if (address.startsWith('/') && !address.startsWith('//')) {
    return withoutQueryAndTrailingSlash(address);
  }
  const origin = originOf(address);
  if (origin === null || !ownOrigins.has(origin)) {
    return null;
  }
  return withoutQueryAndTrailingSlash(new URL(address).pathname);
}

/** Every distinct path on this site that the HTML links to, in the order they first appear. */
export function ownSiteLinksOf(html: string, ownOrigins: ReadonlySet<string>): string[] {
  const paths = new Set<string>();
  for (const match of html.matchAll(ANCHOR_HREF)) {
    const href = match[1] ?? match[2] ?? '';
    const path = ownSitePathOf(href, ownOrigins);
    if (path !== null && path !== '') {
      paths.add(path);
    }
  }
  return [...paths];
}
