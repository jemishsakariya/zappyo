import {
  SITEMAP_TYPES,
  type SitemapEntry,
  type SitemapIndex,
  type SitemapType,
} from '@zappyo/validation';

/** The address of every child sitemap file: `/sitemaps/{name}.xml`. */
export const SITEMAP_FILES_PATH = '/sitemaps';

/** One child sitemap file: its name in the address, the type it lists and its page of entries. */
export type SitemapFileRef = {
  name: string;
  type: SitemapType;
  page: number;
  /** The newest change among its items, or `null`. */
  lastModified: string | null;
};

/**
 * The child files the index lists, in the index's order: `{type}` when a type fits in one file,
 * `{type}-1`, `{type}-2`, … when it needs more, and nothing for a type with no URL (kyp/frontend/seo.md 5).
 */
export function sitemapFiles(index: SitemapIndex): SitemapFileRef[] {
  return index.sitemaps.flatMap(({ type, pages, lastModified }) => {
    if (pages === 1) {
      return [{ name: type, type, page: 1, lastModified }];
    }
    return Array.from({ length: pages }, (_, offset) => ({
      name: `${type}-${String(offset + 1)}`,
      type,
      page: offset + 1,
      lastModified,
    }));
  });
}

function isSitemapType(value: string): value is SitemapType {
  return SITEMAP_TYPES.some((type) => type === value);
}

/**
 * The file a requested name (`games-2.xml`) stands for, when the index has it; otherwise `null` (a 404).
 * A name is accepted only in the form the index uses, so each file has one address.
 */
export function findSitemapFile(index: SitemapIndex, requested: string): SitemapFileRef | null {
  const match = /^([a-z]+)(?:-([1-9][0-9]*))?\.xml$/.exec(requested);
  const type = match?.[1];
  if (match === null || type === undefined || !isSitemapType(type)) {
    return null;
  }
  const name = requested.slice(0, -'.xml'.length);
  return sitemapFiles(index).find((file) => file.name === name) ?? null;
}

const XML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** Text that is safe inside an XML element. */
export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => XML_ESCAPES[character] ?? '');
}

/** A site path or a full address, made absolute on the canonical origin. */
function absolute(origin: string, url: string): string {
  return url.startsWith('/') ? `${origin}${url}` : url;
}

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';
const SITEMAP_NAMESPACE = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const IMAGE_NAMESPACE = 'http://www.google.com/schemas/sitemap-image/1.1';

function lastModLine(lastModified: string | null): string {
  return lastModified === null ? '' : `<lastmod>${escapeXml(lastModified)}</lastmod>`;
}

/** `/sitemap.xml`: the index of the child files. */
export function buildSitemapIndexXml(files: readonly SitemapFileRef[], origin: string): string {
  const items = files.map(
    (file) =>
      `<sitemap><loc>${escapeXml(`${origin}${SITEMAP_FILES_PATH}/${file.name}.xml`)}</loc>${lastModLine(file.lastModified)}</sitemap>`,
  );
  return `${XML_DECLARATION}\n<sitemapindex xmlns="${SITEMAP_NAMESPACE}">\n${items.join('\n')}\n</sitemapindex>\n`;
}

/**
 * One child file: each page's absolute address, its real change time when known (no `priority` or
 * `changefreq`), and a game's thumbnail as an image entry.
 */
export function buildUrlSetXml(entries: readonly SitemapEntry[], origin: string): string {
  const items = entries.map((entry) => {
    const image =
      entry.imageUrl === null
        ? ''
        : `<image:image><image:loc>${escapeXml(absolute(origin, entry.imageUrl))}</image:loc></image:image>`;
    return `<url><loc>${escapeXml(absolute(origin, entry.path))}</loc>${lastModLine(entry.lastModified)}${image}</url>`;
  });
  return `${XML_DECLARATION}\n<urlset xmlns="${SITEMAP_NAMESPACE}" xmlns:image="${IMAGE_NAMESPACE}">\n${items.join('\n')}\n</urlset>\n`;
}
