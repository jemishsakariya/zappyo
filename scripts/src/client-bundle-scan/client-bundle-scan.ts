/**
 * The website's client bundle scan (P8-FE-07, kyp/frontend/security.md section 8): nothing a browser
 * downloads from `apps/web/.next/static` may hold a secret, a sign of server-only code, or a source map.
 *
 * - The value of every secret environment variable of the build (`isSecretName`), when it is long enough to
 *   be told apart from ordinary text, and the variable's name itself: a name such as `REVALIDATE_SECRET`
 *   in browser code means the server's configuration module reached the bundle.
 * - Values that look like a secret whatever their name (`SECRET_PATTERNS`): private keys, connection
 *   strings with a password, and the access key formats of the providers we use.
 * - The error the `server-only` package throws, which is in the bundle only when a server module is.
 * - Source maps: no `.map` file and no `sourceMappingURL` comment (decision 0031 section 5: they go to
 *   Sentry from CI only).
 *
 * Pure functions over the files' names and text, so it is tested without a build; `client-bundle-scan.ts`
 * reads the build and runs it.
 */

/** Variables that are public by design, though their names look secret. */
const PUBLIC_NAMES: ReadonlySet<string> = new Set(['BOT_CHECK_SITE_KEY']);

/** Whether a variable holds a secret the browser must never see. */
export function isSecretName(name: string): boolean {
  if (PUBLIC_NAMES.has(name)) {
    return false;
  }
  return /SECRET|PASSWORD|TOKEN|_KEY$|_KEYS_|ACCESS_KEY|^DATABASE(_TEST)?_URL$|^REDIS_URL$/u.test(
    name,
  );
}

/** Shorter values (a port, `true`, a bucket name) would match ordinary text. */
const MINIMUM_SECRET_LENGTH = 8;

/** Values that are secrets whatever variable they came from. */
export const SECRET_PATTERNS: readonly { name: string; pattern: RegExp }[] = [
  { name: 'a private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/u },
  {
    name: 'a database address with a password',
    pattern: /postgres(?:ql)?:\/\/[^\s"'`/:@]+:[^\s"'`@]+@/u,
  },
  { name: 'a Redis address with a password', pattern: /rediss?:\/\/[^\s"'`/@]*:[^\s"'`@]+@/u },
  { name: 'an AWS access key id', pattern: /\bAKIA[0-9A-Z]{16}\b/u },
  { name: 'a Garage access key id', pattern: /\bGK[0-9a-f]{24}\b/u },
  { name: 'a GitHub token', pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/u },
  { name: 'a Cloudflare Turnstile secret key', pattern: /\b0x4AAAAAAA[A-Za-z0-9_-]{20,}\b/u },
];

/** What `server-only` throws; it is in the bundle only when a server module is. */
const SERVER_ONLY_MESSAGE = 'cannot be imported from a Client Component module';

export interface ClientFile {
  /** The path inside the build folder, for the report. */
  path: string;
  text: string;
}

/** Everything wrong with the client files; empty when the bundle is clean. */
export function scanClientBundle(
  files: readonly ClientFile[],
  environment: Readonly<Record<string, string | undefined>>,
): string[] {
  const secrets = Object.entries(environment).filter(
    (entry): entry is [string, string] => isSecretName(entry[0]) && entry[1] !== undefined,
  );
  const findings: string[] = [];
  for (const file of files) {
    if (file.path.endsWith('.map')) {
      findings.push(`${file.path}: a source map is served`);
      continue;
    }
    if (/[#@] sourceMappingURL=/u.test(file.text)) {
      findings.push(`${file.path}: points to a source map`);
    }
    for (const [name, value] of secrets) {
      if (value.length >= MINIMUM_SECRET_LENGTH && file.text.includes(value)) {
        findings.push(`${file.path}: holds the value of ${name}`);
      }
      if (file.text.includes(name)) {
        findings.push(`${file.path}: names ${name} (server configuration in the browser)`);
      }
    }
    for (const { name, pattern } of SECRET_PATTERNS) {
      if (pattern.test(file.text)) {
        findings.push(`${file.path}: holds ${name}`);
      }
    }
    if (file.text.includes(SERVER_ONLY_MESSAGE)) {
      findings.push(`${file.path}: holds a server-only module`);
    }
  }
  return findings;
}
