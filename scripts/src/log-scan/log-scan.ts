/**
 * The log scan of P8-BE-04 (kyp/backend/security.md section 14): reads log lines and reports anything that
 * must never be in a log: passwords, tokens, cookies, signed URLs, keys, the environment's own secret
 * values, email addresses and client IP addresses. `pnpm logs:scan <file>…` runs it over log files.
 *
 * A finding names the rule, the file and line, and a masked excerpt, so the report itself leaks nothing.
 */

/** One thing found in one line. */
export interface LogFinding {
  rule: LogScanRuleName;
  /** 1-based line number. */
  line: number;
  /** The match with its middle masked, enough to find it in the file. */
  excerpt: string;
}

export const LOG_SCAN_RULES = [
  'password',
  'token',
  'cookie',
  'authorization',
  'signed-url',
  'private-key',
  'jwt',
  'query-secret',
  'environment-secret',
  'email',
  'ip-address',
] as const;

export type LogScanRuleName = (typeof LOG_SCAN_RULES)[number];

/** Values the logger writes in place of a removed one. */
const REDACTION_MARKERS = ['[REDACTED]', '[Redacted]', '[removed]'];

/** A JSON key holding a value that is not a redaction marker. */
function jsonKeyWithValue(keyPattern: string): RegExp {
  return new RegExp(`"(?:${keyPattern})"\\s*:\\s*"(?!\\[)[^"]{1,}"`, 'gi');
}

const PATTERN_RULES: ReadonlyArray<{ rule: LogScanRuleName; pattern: RegExp }> = [
  {
    rule: 'password',
    pattern: jsonKeyWithValue('[A-Za-z]*password|passwd|pwd'),
  },
  // The whole key must match, so `tokenHash` (a hash, not a token) is left alone.
  { rule: 'token', pattern: jsonKeyWithValue('[A-Za-z]*token|[A-Za-z]*secret|totpCode') },
  { rule: 'cookie', pattern: jsonKeyWithValue('cookie|set-cookie') },
  {
    rule: 'authorization',
    pattern: /(?:"authorization"\s*:\s*"(?!\[)[^"]+"|\bBearer\s+[\w.~+/-]{8,})/gi,
  },
  { rule: 'signed-url', pattern: /X-Amz-(?:Signature|Credential)=[^&\s"]+/g },
  { rule: 'private-key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { rule: 'jwt', pattern: /\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}/g },
  {
    rule: 'query-secret',
    pattern: /[?&](?:token|code|key|secret|password|signature)=[^&\s"#]{4,}/gi,
  },
  { rule: 'email', pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
];

const IPV4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g;
const IPV6_FIELD = /"(?:ip|remoteAddress|clientIp|address)"\s*:\s*"([0-9a-f:]*:[0-9a-f:]+)"/gi;
/**
 * Fields that exist only to hold a client's address or port, such as Fastify's default request log
 * (`"remoteAddress":"127.0.0.1","remotePort":40620`). A finding whatever the value, so a local run
 * catches them even though every local address is one of ours.
 */
const CLIENT_ADDRESS_FIELD =
  /"(?:remoteAddress|remotePort|clientIp|ipAddress)"\s*:\s*("[^"]*"|\d+)/g;
/** Fastify's start-up lines name the server's own addresses, never a visitor's. */
const OWN_ADDRESS_LINE = /"msg"\s*:\s*"Server listening at /;

/** Addresses of our own machines and networks, never a visitor's. */
function isInfrastructureAddress(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => part > 255)) {
    // Not an address at all (a version number such as 1.2.3.400).
    return true;
  }
  const [first = 0, second = 0] = parts;
  return (
    first === 0 ||
    first === 127 ||
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 169 && second === 254)
  );
}

function isInfrastructureIpv6(address: string): boolean {
  const lower = address.toLowerCase();
  return (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  );
}

/** Masks the middle of a value, so a report shows where a finding is without repeating it. */
export function maskExcerpt(text: string): string {
  const visible = Math.min(6, Math.floor(text.length / 4));
  if (text.length <= 8) {
    return '*'.repeat(text.length);
  }
  return `${text.slice(0, visible)}…${text.slice(text.length - visible)} (${String(text.length)} chars)`;
}

export interface LogScanOptions {
  /**
   * The environment's secret values (keys, passwords, shared secrets): any of them in a log is a finding.
   * Values shorter than 12 characters are ignored, so a short test value cannot match everywhere.
   */
  secretValues?: readonly string[];
  /** Email addresses that may appear, such as the site's own sender address. Compared case-insensitively. */
  allowedEmails?: readonly string[];
}

const MIN_SECRET_LENGTH = 12;

function findInLine(text: string, lineNumber: number, options: LogScanOptions): LogFinding[] {
  const findings: LogFinding[] = [];
  const allowedEmails = new Set((options.allowedEmails ?? []).map((email) => email.toLowerCase()));
  for (const { rule, pattern } of PATTERN_RULES) {
    for (const [match] of text.matchAll(pattern)) {
      if (REDACTION_MARKERS.some((marker) => match.includes(marker))) {
        continue;
      }
      if (rule === 'email' && allowedEmails.has(match.toLowerCase())) {
        continue;
      }
      findings.push({ rule, line: lineNumber, excerpt: maskExcerpt(match) });
    }
  }
  for (const [field] of text.matchAll(CLIENT_ADDRESS_FIELD)) {
    findings.push({ rule: 'ip-address', line: lineNumber, excerpt: maskExcerpt(field) });
  }
  if (OWN_ADDRESS_LINE.test(text)) {
    return [...findings, ...findSecretValues(text, lineNumber, options)];
  }
  for (const [address] of text.matchAll(IPV4)) {
    if (!isInfrastructureAddress(address)) {
      findings.push({ rule: 'ip-address', line: lineNumber, excerpt: maskExcerpt(address) });
    }
  }
  for (const [, address = ''] of text.matchAll(IPV6_FIELD)) {
    if (!isInfrastructureIpv6(address)) {
      findings.push({ rule: 'ip-address', line: lineNumber, excerpt: maskExcerpt(address) });
    }
  }
  return [...findings, ...findSecretValues(text, lineNumber, options)];
}

function findSecretValues(text: string, lineNumber: number, options: LogScanOptions): LogFinding[] {
  return (options.secretValues ?? [])
    .filter((secret) => secret.length >= MIN_SECRET_LENGTH && text.includes(secret))
    .map((secret) => ({
      rule: 'environment-secret' as const,
      line: lineNumber,
      excerpt: maskExcerpt(secret),
    }));
}

/** Every finding in a log's text, in line order. */
export function scanLog(text: string, options: LogScanOptions = {}): LogFinding[] {
  return text.split('\n').flatMap((line, index) => findInLine(line, index + 1, options));
}

/** Environment variables whose values are secrets (`.env.example`); their values must never be logged. */
export const SECRET_VARIABLES = [
  'ENCRYPTION_KEY',
  'ENCRYPTION_KEYS_PREVIOUS',
  'HASH_KEY',
  'API_INTERNAL_SECRET',
  'API_WEBSITE_SECRET',
  'REVALIDATE_SECRET',
  'STORAGE_SECRET_ACCESS_KEY',
  'SMTP_PASSWORD',
  'BOT_CHECK_SECRET_KEY',
  'GARAGE_ADMIN_TOKEN',
  'GARAGE_RPC_SECRET',
  'SENTRY_DSN',
  'CLOUDFLARE_PURGE_TOKEN',
  // The server's environment file holds the database and Redis passwords on their own, not in URLs.
  'POSTGRES_PASSWORD',
  'POSTGRES_APP_PASSWORD',
  'REDIS_PASSWORD',
] as const;

/** The password inside a connection URL such as `postgresql://user:password@host/db`. */
function passwordOfUrl(value: string): string | null {
  try {
    const password = decodeURIComponent(new URL(value).password);
    return password === '' ? null : password;
  } catch {
    return null;
  }
}

/** The secret values of an environment: the secret variables, and passwords inside connection URLs. */
export function secretValuesOf(environment: Record<string, string | undefined>): string[] {
  const values = SECRET_VARIABLES.flatMap((name) => {
    const value = environment[name];
    if (value === undefined || value === '') {
      return [];
    }
    // ENCRYPTION_KEYS_PREVIOUS is "2:<hex>, 1:<hex>".
    return value.split(',').map((entry) => entry.trim().replace(/^\d+:/, ''));
  });
  const urlPasswords = Object.entries(environment)
    .filter(([name]) => name.endsWith('_URL'))
    .map(([, value]) => (value === undefined ? null : passwordOfUrl(value)))
    .filter((password): password is string => password !== null);
  return [...new Set([...values, ...urlPasswords])];
}
