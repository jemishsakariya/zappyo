import { describe, expect, it } from 'vitest';

import { quarantineCorsRules } from './upload-cors.js';

describe('quarantineCorsRules', () => {
  it('allows only PUT from the admin panel and the website, and exposes the ETag', () => {
    expect(
      quarantineCorsRules({
        adminOrigin: 'http://localhost:3001',
        webOrigin: 'http://localhost:3000',
      }),
    ).toEqual([
      {
        allowedOrigins: ['http://localhost:3001', 'http://localhost:3000'],
        allowedMethods: ['PUT'],
        allowedHeaders: ['content-type'],
        exposeHeaders: ['ETag'],
        maxAgeSeconds: 3600,
      },
    ]);
  });
});
