import { describe, expect, it } from 'vitest';

import { createGarageAdminClient, GarageAdminError, type FetchFunction } from './admin-client.js';

function recordingFetch(status: number, body: string) {
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const fetchFunction: FetchFunction = (url, init) => {
    requests.push({ url, init });
    return Promise.resolve(new Response(body, { status }));
  };
  return { fetchFunction, requests };
}

describe('createGarageAdminClient', () => {
  it('sends a GET with the token and the query for a read operation', async () => {
    const { fetchFunction, requests } = recordingFetch(200, '{"id":"b1"}');
    const admin = createGarageAdminClient({
      baseUrl: 'http://garage:3903',
      token: 'secret-token',
      fetch: fetchFunction,
    });

    const result = await admin.call('GetBucketInfo', { query: { globalAlias: 'zappyo-media' } });

    expect(result).toEqual({ id: 'b1' });
    expect(requests[0]?.url).toBe('http://garage:3903/v2/GetBucketInfo?globalAlias=zappyo-media');
    expect(requests[0]?.init.method).toBe('GET');
    expect(requests[0]?.init.headers).toMatchObject({ Authorization: 'Bearer secret-token' });
  });

  it('sends a POST with a JSON body for a write operation', async () => {
    const { fetchFunction, requests } = recordingFetch(200, '{}');
    const admin = createGarageAdminClient({
      baseUrl: 'http://garage:3903',
      token: 't',
      fetch: fetchFunction,
    });

    await admin.call('CreateBucket', { body: { globalAlias: 'zappyo-games' } });

    expect(requests[0]?.init.method).toBe('POST');
    expect(requests[0]?.init.body).toBe('{"globalAlias":"zappyo-games"}');
  });

  it('turns an error answer into a GarageAdminError with status and code', async () => {
    const { fetchFunction } = recordingFetch(
      404,
      '{"code":"NoSuchBucket","message":"Bucket not found: x"}',
    );
    const admin = createGarageAdminClient({
      baseUrl: 'http://garage:3903',
      token: 't',
      fetch: fetchFunction,
    });

    const error: unknown = await admin.call('GetBucketInfo').catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(GarageAdminError);
    expect(error).toMatchObject({ status: 404, code: 'NoSuchBucket' });
  });
});
