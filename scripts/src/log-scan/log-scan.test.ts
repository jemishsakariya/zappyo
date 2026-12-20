import { describe, expect, it } from 'vitest';

import { maskExcerpt, scanLog, secretValuesOf, type LogScanRuleName } from './log-scan.js';

function rulesFound(line: string, options = {}): LogScanRuleName[] {
  return scanLog(line, options).map((finding) => finding.rule);
}

describe('scanLog', () => {
  it.each<[LogScanRuleName, string]>([
    ['password', '{"msg":"login","body":{"email":"x","password":"hunter2-hunter2"}}'],
    ['password', '{"newPassword":"correct horse battery"}'],
    ['token', '{"csrfToken":"abcdefghijklmnop"}'],
    ['token', '{"uploadToken":"Zk3p9Q0aLm"}'],
    ['token', '{"clientSecret":"s3cr3t-value"}'],
    ['token', '{"totpCode":"123456"}'],
    ['cookie', '{"headers":{"cookie":"__Host-zappyo_admin=abc"}}'],
    ['cookie', '{"set-cookie":"__Host-zappyo_admin=abc; Path=/"}'],
    ['authorization', '{"authorization":"Basic dXNlcjpwYXNz"}'],
    ['authorization', 'calling with Bearer abcdefghijklmnopqrstuvwxyz'],
    [
      'signed-url',
      'PUT https://s3/zappyo-quarantine/x?X-Amz-Credential=GK12%2F2026&X-Amz-Signature=ab12',
    ],
    ['private-key', '-----BEGIN RSA PRIVATE KEY-----'],
    ['jwt', 'token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N'],
    ['query-secret', '{"req":{"url":"/v1/preview/pages/1?token=AbCdEfGh123"}}'],
    ['email', '{"msg":"sent","to":"visitor@example.com"}'],
    ['ip-address', '{"req":{"remoteAddress":"203.0.113.7"}}'],
    ['ip-address', '{"ip":"2001:db8::1"}'],
    // Fastify's default request log, as the API wrote it before P8-BE-04: a local address, still a finding.
    [
      'ip-address',
      '{"req":{"method":"GET","url":"/health/live","host":"localhost:4101","remoteAddress":"127.0.0.1","remotePort":40620}}',
    ],
  ])('finds %s in %s', (rule, line) => {
    expect(rulesFound(line)).toContain(rule);
  });

  it('finds a value of the environment’s own secrets anywhere in a line', () => {
    const secret = 'f'.repeat(64);
    expect(rulesFound(`connecting with ${secret} now`, { secretValues: [secret] })).toEqual([
      'environment-secret',
    ]);
  });

  it.each([
    '{"level":"info","requestId":"req_6a0c","msg":"request completed","res":{"statusCode":200}}',
    '{"headers":{"cookie":"[REDACTED]","authorization":"[REDACTED]"},"password":"[REDACTED]"}',
    '{"tokenHash":"9f86d081884c7d659a2feaa0c55ad015","ipHash":"2c26b46b68ffc68ff99b453c1d304134"}',
    '{"msg":"listening","address":"http://127.0.0.1:4000","host":"0.0.0.0"}',
    '{"msg":"connected","host":"10.0.4.2","other":"172.18.0.5","lan":"192.168.1.20"}',
    '{"error":{"code":"RATE_LIMITED"},"url":"/v1/games?page=2&sort=-publishedAt"}',
    '{"msg":"ready","versions":"ioredis@6.1.1 pino@10.1.0"}',
    '{"ip":"::1"}',
    '{"level":"info","service":"api","msg":"Server listening at http://192.0.2.2:4101"}',
    '{"req":{"method":"GET","path":"/health/live","host":"localhost:4101"},"msg":"incoming request"}',
  ])('finds nothing in a clean line: %s', (line) => {
    expect(rulesFound(line)).toEqual([]);
  });

  it('lets the allowed sender address through, in any letter case', () => {
    const line = '{"from":"No-Reply@Zappyo.Local","to":"someone@example.com"}';
    expect(rulesFound(line, { allowedEmails: ['no-reply@zappyo.local'] })).toEqual(['email']);
  });

  it('ignores secret values too short to be real, so they cannot match everywhere', () => {
    expect(rulesFound('{"msg":"unused"}', { secretValues: ['unused'] })).toEqual([]);
  });

  it('reports the line number and never the whole value', () => {
    const findings = scanLog('{"msg":"ok"}\n{"to":"visitor@example.com"}');
    expect(findings.map(({ rule, line }) => ({ rule, line }))).toEqual([
      { rule: 'email', line: 2 },
    ]);
    expect(findings[0]?.excerpt).not.toContain('visitor@example.com');
  });
});

describe('maskExcerpt', () => {
  it('keeps both ends of a long value and hides a short one completely', () => {
    expect(maskExcerpt('abcdefghijklmnopqrstuvwxyz')).toBe('abcdef…uvwxyz (26 chars)');
    expect(maskExcerpt('secret')).toBe('******');
  });
});

describe('secretValuesOf', () => {
  it('collects the secret variables, the older encryption keys and the passwords in URLs', () => {
    const values = secretValuesOf({
      ENCRYPTION_KEY: 'a'.repeat(64),
      ENCRYPTION_KEYS_PREVIOUS: `2:${'b'.repeat(64)}, 1:${'c'.repeat(64)}`,
      API_INTERNAL_SECRET: 'internal-secret-0123456789',
      SMTP_PASSWORD: '',
      DATABASE_URL: 'postgresql://zappyo:db-password-123@localhost:5432/zappyo',
      REDIS_URL: 'redis://localhost:6379',
      WEB_ORIGIN: 'http://localhost:3000',
    });
    expect(values).toEqual([
      'a'.repeat(64),
      'b'.repeat(64),
      'c'.repeat(64),
      'internal-secret-0123456789',
      'db-password-123',
    ]);
  });

  it('collects the database and Redis passwords of a server environment file', () => {
    const values = secretValuesOf({
      POSTGRES_PASSWORD: 'owner-password-0123456789',
      POSTGRES_APP_PASSWORD: 'app-password-0123456789',
      REDIS_PASSWORD: 'redis-password-0123456789',
    });

    expect(values).toEqual([
      'owner-password-0123456789',
      'app-password-0123456789',
      'redis-password-0123456789',
    ]);
  });
});
