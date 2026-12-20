import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { expandedTokens, nginxTokens, repeatedHeaders } from './production-headers.js';

const PROXY = path.resolve(import.meta.dirname, '../../../infrastructure/proxy');

describe('nginxTokens', () => {
  it('splits words, braces and semicolons, keeps quoted words whole and drops comments', () => {
    const text = [
      '# a comment',
      'location ~ "^/a{1,2}$" { # another',
      '  add_header X-One "a; b" always;',
      '}',
    ].join('\n');

    expect(nginxTokens(text)).toEqual([
      'location',
      '~',
      '^/a{1,2}$',
      '{',
      'add_header',
      'X-One',
      'a; b',
      'always',
      ';',
      '}',
    ]);
  });
});

describe('repeatedHeaders', () => {
  it('finds a header that a server adds and one of its locations adds again, wherever it stands', () => {
    const tokens = nginxTokens(
      [
        'server {',
        '  server_name assets.${ZAPPYO_DOMAIN};',
        '  location /media/ { add_header Cross-Origin-Resource-Policy same-site always; }',
        '  add_header cross-origin-resource-policy same-site always;',
        '  location / { add_header X-Other 1; }',
        '}',
      ].join('\n'),
    );

    expect(repeatedHeaders(tokens)).toEqual([
      {
        block: 'server assets.${ZAPPYO_DOMAIN} > location /media/',
        header: 'cross-origin-resource-policy',
      },
    ]);
  });

  it('allows the same header in two sibling locations or two servers', () => {
    const tokens = nginxTokens(
      [
        'server { location /a/ { add_header X-One 1; } location /b/ { add_header X-One 2; } }',
        'server { add_header X-One 3; }',
      ].join('\n'),
    );

    expect(repeatedHeaders(tokens)).toEqual([]);
  });
});

describe('the production proxy configuration', () => {
  const tokens = expandedTokens(path.join(PROXY, 'production/zappyo.conf.template'), PROXY);

  it('takes in the shared media locations and the production snippets', () => {
    expect(tokens).toContain('/media/');
    expect(tokens).toContain('Strict-Transport-Security');
  });

  it('sends no response header twice, though locations keep the headers of their server', () => {
    expect(repeatedHeaders(tokens)).toEqual([]);
  });
});
