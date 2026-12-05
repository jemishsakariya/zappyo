import { revalidateTag } from 'next/cache';

import { getConfig } from '@/lib/config';
import { handleRevalidate } from '@/lib/revalidate';

/**
 * `POST /internal/revalidate`: the worker calls it after an admin change. The next request for data with a
 * refreshed tag waits for fresh data instead of being served the old copy (`expire: 0`, FE-0012).
 */
export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return handleRevalidate(request, {
    secret: getConfig().revalidateSecret,
    refreshTag: (tag) => {
      revalidateTag(tag, { expire: 0 });
    },
  });
}
