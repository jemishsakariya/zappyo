import { PublicHomepageSectionSchema, type PublicHomepageSection } from '@zappyo/validation';
import { z } from 'zod';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';
import { logServerWarning } from '@/lib/server-log';

import { cachedRead } from './catalog-request';

/*
 * Read on the server and kept in the Next.js data cache under the tags of
 * kyp/frontend/routing-and-rendering.md section 2. The API's refresh job clears those tags when the data
 * changes; the time limits only heal a missed refresh.
 */

/** The homepage answer with each section still unread, so one section the website cannot read is skipped. */
const LenientHomepageSchema = z.object({ data: z.array(z.unknown()) });

/** A section's `type` and `key` for the log, when it has them. */
function describe(section: unknown): Record<string, unknown> {
  const parsed = z.object({ type: z.string(), key: z.string() }).partial().safeParse(section);
  return parsed.success ? parsed.data : {};
}

/**
 * The homepage's visible sections in order (`GET /v1/homepage`). A section of a type this website does not
 * know yet, or one that does not match its schema, is left out and logged, so the rest of the page still
 * shows (P3-FE-04).
 */
export async function getHomepage(): Promise<PublicHomepageSection[]> {
  const homepage = await cachedRead(
    '/v1/homepage',
    LenientHomepageSchema,
    [cacheTags.home()],
    CACHE_LIFETIME_SECONDS.list,
  );
  const sections: PublicHomepageSection[] = [];
  for (const raw of homepage.data) {
    const parsed = PublicHomepageSectionSchema.safeParse(raw);
    if (parsed.success) {
      sections.push(parsed.data);
    } else {
      logServerWarning('Homepage section skipped: the website cannot read it', describe(raw));
    }
  }
  return sections;
}
