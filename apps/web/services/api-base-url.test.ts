// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { apiBaseUrl } from './api-base-url';

describe('apiBaseUrl (the client components version)', () => {
  it('refuses to run on the server, where it has no API address', () => {
    expect(() => apiBaseUrl()).toThrow('while rendering on the server');
  });
});
