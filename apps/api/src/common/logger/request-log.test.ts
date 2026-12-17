import { afterEach, describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';

import { requestLogValue } from './request-log.js';

describe('requestLogValue', () => {
  it('keeps the method, the path without its query string, and the host', () => {
    const value = requestLogValue({
      method: 'GET',
      url: '/v1/games/preview?token=secret-value',
      host: 'api.zappyo.test',
      ip: '203.0.113.9',
    });

    expect(value).toEqual({ method: 'GET', path: '/v1/games/preview', host: 'api.zappyo.test' });
  });

  it('gives empty fields for something that is not a request', () => {
    expect(requestLogValue('GET /')).toEqual({
      method: undefined,
      path: undefined,
      host: undefined,
    });
  });
});

describe('the request log', () => {
  let testApp: TestApp | undefined;

  afterEach(async () => {
    await testApp?.close();
    testApp = undefined;
  });

  it('never holds the client’s address or the query string', async () => {
    testApp = await buildTestApp();

    await testApp.app.inject({
      method: 'GET',
      url: '/health/live?token=never-logged-value',
      remoteAddress: '203.0.113.9',
    });

    const incoming = testApp.logLines.find((line) => line.msg === 'incoming request');
    expect(incoming?.req).toEqual({ method: 'GET', path: '/health/live', host: 'localhost:80' });
    const everything = JSON.stringify(testApp.logLines);
    expect(everything).not.toContain('203.0.113.9');
    expect(everything).not.toContain('never-logged-value');
  });
});
