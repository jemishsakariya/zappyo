// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { listFaqGroups } from './faqs.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

type FetchCall = [url: string, init: { next?: { tags: string[] } }];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the FAQ groups', () => {
  it('reads a scope’s groups under the faqs tag', async () => {
    const groups = [{ title: 'Playing', faqs: [{ question: 'Free?', answerHtml: '<p>Yes.</p>' }] }];
    const fetchMock = vi.fn<(...args: FetchCall) => Promise<Response>>(() =>
      Promise.resolve(Response.json({ data: groups })),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await listFaqGroups('GLOBAL')).toEqual(groups);
    const [url, init] = fetchMock.mock.calls.at(-1) ?? ['', {}];
    expect(url).toBe('http://api.internal:4000/v1/faqs?scope=GLOBAL');
    expect(init.next?.tags).toEqual(['faqs']);
  });
});
