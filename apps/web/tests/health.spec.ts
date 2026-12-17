import { expect, test } from './support/csp-test';

test('GET /internal/health answers 200 and is never cached', async ({ request }) => {
  const response = await request.get('/internal/health');
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  expect(await response.json()).toEqual({ status: 'ok' });
});
