/**
 * Suspicious-pattern checks for the JavaScript and HTML of a game build (kyp/backend/game-pipeline.md
 * section 6, "Script heuristics").
 *
 * Almost every finding is ADVISORY: it is shown to the reviewer and never rejects a build, because games do
 * odd things for honest reasons. Only rules on the "always block" list (known crypto-miners) reject it.
 * Isolation, not these checks, is what keeps visitors safe (kyp/security.md).
 */
import type { ScanFinding } from '@zappyo/validation';

export type ScanFindingSeverity = ScanFinding['severity'];

export interface HeuristicRule {
  /** Stable id, saved in the scan result. */
  id: string;
  severity: ScanFindingSeverity;
  /** What the reviewer reads. */
  message: string;
  /** Does the rule look at this kind of file? */
  appliesTo: 'script' | 'html' | 'both';
  matches: (text: string, context: HeuristicContext) => boolean;
}

export interface HeuristicContext {
  /** Hosts the game may load code from: the game's network allowlist. Exact host names, lowercase. */
  allowedScriptHosts: ReadonlySet<string>;
}

/** Below this many `_0x…` names a file is merely minified, not run through an obfuscator. */
const OBFUSCATED_NAME_THRESHOLD = 50;

/** Known in-browser miners and their pools. Matching any of them rejects the build. */
const CRYPTO_MINER_PATTERN =
  /coinhive|coin-hive\.com|authedmine\.com|crypto-loot\.com|cryptoloot|webminepool|minero\.cc|coinimp\.com|jsecoin\.com|cryptonight\.wasm|CoinHive\.Anonymous/iu;
const TOP_NAVIGATION_PATTERN =
  /\b(?:top|parent)\.location(?:\.href)?\s*=(?!=)|\b(?:top|parent)\.location\.(?:replace|assign)\s*\(/u;
const COOKIE_PATTERN = /\bdocument\.cookie\b/u;
const PASSWORD_FIELD_PATTERN = /<input\b[^>]*\btype\s*=\s*["']?password\b/iu;
const EVAL_OF_DECODED_PATTERN =
  /\b(?:eval|Function)\s*\(\s*(?:atob|unescape|decodeURIComponent|String\.fromCharCode)\s*\(/u;
const OBFUSCATED_NAME_PATTERN = /\b_0x[0-9a-f]{4,6}\b/gu;
/** `<script src="https://host/…">`, `//host/…`, `import … from "https://host/…"`, `importScripts("https://host/…")`. */
const EXTERNAL_SCRIPT_PATTERNS = [
  /<script\b[^>]*\bsrc\s*=\s*["']?(?:https?:)?\/\/([^/"'\s>?#]+)/giu,
  /\bimport\b[^'"`;]*?["'`](?:https?:)?\/\/([^/"'`\s?#]+)/giu,
  /\bimportScripts\s*\(\s*["'`](?:https?:)?\/\/([^/"'`\s?#]+)/giu,
];

export const HEURISTIC_RULES: readonly HeuristicRule[] = [
  {
    id: 'crypto-miner',
    severity: 'BLOCK',
    message: 'Contains known in-browser crypto-mining code.',
    appliesTo: 'both',
    matches: (text) => CRYPTO_MINER_PATTERN.test(text),
  },
  {
    id: 'top-navigation',
    severity: 'ADVISORY',
    message: 'Tries to send the whole page somewhere else (top or parent navigation).',
    appliesTo: 'both',
    matches: (text) => TOP_NAVIGATION_PATTERN.test(text),
  },
  {
    id: 'cookie-access',
    severity: 'ADVISORY',
    message: 'Reads or writes cookies.',
    appliesTo: 'both',
    matches: (text) => COOKIE_PATTERN.test(text),
  },
  {
    id: 'password-field',
    severity: 'ADVISORY',
    message: 'Shows a password field, which could be used to collect credentials.',
    appliesTo: 'html',
    matches: (text) => PASSWORD_FIELD_PATTERN.test(text),
  },
  {
    id: 'obfuscation',
    severity: 'ADVISORY',
    message:
      'Looks heavily obfuscated (decoded code run with eval, or many obfuscator-style names).',
    appliesTo: 'both',
    matches: (text) =>
      EVAL_OF_DECODED_PATTERN.test(text) ||
      (text.match(OBFUSCATED_NAME_PATTERN)?.length ?? 0) >= OBFUSCATED_NAME_THRESHOLD,
  },
  {
    id: 'external-script',
    severity: 'ADVISORY',
    message: 'Loads code from a host that is not in the game’s network allowlist.',
    appliesTo: 'both',
    matches: (text, context) =>
      externalScriptHostsOf(text).some((host) => !context.allowedScriptHosts.has(host)),
  },
];

/** Every rule that matches one file's text, as scan findings. */
export function scanScriptText(
  path: string,
  kind: 'script' | 'html',
  text: string,
  context: HeuristicContext,
): ScanFinding[] {
  return HEURISTIC_RULES.filter(
    (rule) => (rule.appliesTo === 'both' || rule.appliesTo === kind) && rule.matches(text, context),
  ).map((rule) => ({ rule: rule.id, severity: rule.severity, path, message: rule.message }));
}

/** The hosts a file loads scripts from, lowercase and without a port. */
export function externalScriptHostsOf(text: string): string[] {
  const hosts = new Set<string>();
  for (const pattern of EXTERNAL_SCRIPT_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const host = match[1]?.toLowerCase().replace(/:\d+$/u, '');
      if (host !== undefined && host !== '') {
        hosts.add(host);
      }
    }
  }
  return [...hosts];
}
