/**
 * The stack the outside-access checks run against, read once from the environment (kyp/conventions.md
 * section 7). Every host is worked out from the registered domain and the stack's naming, as the production
 * proxy names them (infrastructure/proxy/production/zappyo.conf.template, decision 0039): each host is one
 * label under the domain, so staging is
 *
 *   OUTSIDE_ACCESS_DOMAIN=zappyo.games OUTSIDE_ACCESS_SITE_HOST=staging.zappyo.games \
 *   OUTSIDE_ACCESS_HOST_PREFIX=staging- OUTSIDE_ACCESS_GAME_KEY_PREFIX=s \
 *   pnpm --filter @zappyo/outside-access check:outside
 *
 * | Variable | Meaning |
 * |---|---|
 * | `OUTSIDE_ACCESS_DOMAIN` | Required. The registered domain (`zappyo.games`), also the game domain |
 * | `OUTSIDE_ACCESS_SITE_HOST` | The website's host (default: the domain; staging `staging.zappyo.games`) |
 * | `OUTSIDE_ACCESS_HOST_PREFIX` | Put before www., admin., assets. and uploads. (default none; staging `staging-`) |
 * | `OUTSIDE_ACCESS_GAME_KEY_PREFIX` | The first letter of the stack's game keys (default `g`; staging `s`) |
 * | `OUTSIDE_ACCESS_CONNECT_TO` | `<address>:<port>` to connect to instead of each host's own address, like curl's `--connect-to` (the production-stack check). Host names and certificates are still checked |
 * | `OUTSIDE_ACCESS_QUARANTINE_BUCKET` | The quarantine bucket's name (default `zappyo-quarantine`) |
 * | `OUTSIDE_ACCESS_QUARANTINE_KEY` | The key of a file known to be in quarantine; the checks try to read it |
 * | `OUTSIDE_ACCESS_DRAFT_PAGE_URL` | The page of a build that is not live (an unpublished game's `index.html`) |
 * | `OUTSIDE_ACCESS_GAME_FILE_URL` | Any file of a game build, to check a game host's headers |
 * | `OUTSIDE_ACCESS_PLAYERS` | `register`: sign two players up (only where the API's bot check is in test mode, so never on production); or `a@x:passA,b@x:passB` for two existing accounts. Unset: the player checks are skipped |
 *
 * A check whose variable is unset is skipped, and Vitest reports it as skipped.
 */
import { z } from 'zod';

export interface PlayerCredentials {
  readonly email: string;
  readonly password: string;
}

export interface OutsideTarget {
  readonly domain: string;
  readonly hosts: {
    readonly web: string;
    readonly www: string;
    readonly admin: string;
    readonly assets: string;
    readonly uploads: string;
    readonly gameDomain: string;
  };
  /** A game key the stack's game hosts answer (no such game exists): the stack's letter, then `check01`. */
  readonly sampleGameKey: string;
  readonly connectTo: { readonly address: string; readonly port: number } | undefined;
  readonly quarantineBucket: string;
  readonly quarantineKey: string | undefined;
  readonly draftPageUrl: string | undefined;
  readonly gameFileUrl: string | undefined;
  readonly players: 'register' | readonly [PlayerCredentials, PlayerCredentials] | undefined;
}

const optionalText = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value === '' ? undefined : value));

const DOMAIN_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

const TargetEnvSchema = z.object({
  OUTSIDE_ACCESS_DOMAIN: z.string().regex(DOMAIN_PATTERN, 'must be a domain such as zappyo.games'),
  OUTSIDE_ACCESS_SITE_HOST: optionalText.pipe(
    z.string().regex(DOMAIN_PATTERN, 'must be a host such as staging.zappyo.games').optional(),
  ),
  OUTSIDE_ACCESS_HOST_PREFIX: optionalText.pipe(
    z
      .string()
      .regex(/^[a-z0-9]+-$/, 'must be letters or digits and a hyphen, such as staging-')
      .optional(),
  ),
  OUTSIDE_ACCESS_GAME_KEY_PREFIX: optionalText.pipe(
    z
      .string()
      .regex(/^[a-z]$/, 'must be one lowercase letter')
      .optional(),
  ),
  OUTSIDE_ACCESS_CONNECT_TO: optionalText.pipe(
    z
      .string()
      .regex(/^[^\s:]+:\d+$/, 'must be <address>:<port>')
      .optional(),
  ),
  OUTSIDE_ACCESS_QUARANTINE_BUCKET: optionalText,
  OUTSIDE_ACCESS_QUARANTINE_KEY: optionalText,
  OUTSIDE_ACCESS_DRAFT_PAGE_URL: optionalText.pipe(z.url().optional()),
  OUTSIDE_ACCESS_GAME_FILE_URL: optionalText.pipe(z.url().optional()),
  OUTSIDE_ACCESS_PLAYERS: optionalText,
});

/** `a@x:passA,b@x:passB` → two accounts. A password may hold `:` but not `,`. */
export function parsePlayers(
  value: string | undefined,
): 'register' | readonly [PlayerCredentials, PlayerCredentials] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === 'register') {
    return 'register';
  }
  const accounts = value.split(',').map((pair) => {
    const separator = pair.indexOf(':');
    if (separator <= 0 || separator === pair.length - 1) {
      throw new Error(
        'OUTSIDE_ACCESS_PLAYERS: expected "register" or "email:password,email:password".',
      );
    }
    return { email: pair.slice(0, separator), password: pair.slice(separator + 1) };
  });
  const [first, second] = accounts;
  if (accounts.length !== 2 || first === undefined || second === undefined) {
    throw new Error('OUTSIDE_ACCESS_PLAYERS: give exactly two accounts.');
  }
  return [first, second];
}

/** Check the variables; the error names each wrong one, never its value. */
export function parseOutsideTarget(environment: Record<string, string | undefined>): OutsideTarget {
  const result = TargetEnvSchema.safeParse(environment);
  if (!result.success) {
    throw new Error(
      `Invalid outside-access settings:\n${result.error.issues
        .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
        .join('\n')}`,
    );
  }
  const env = result.data;
  const domain = env.OUTSIDE_ACCESS_DOMAIN;
  const connectTo = env.OUTSIDE_ACCESS_CONNECT_TO;
  const separator = connectTo?.lastIndexOf(':') ?? -1;
  const prefix = env.OUTSIDE_ACCESS_HOST_PREFIX ?? '';
  return {
    domain,
    hosts: {
      web: env.OUTSIDE_ACCESS_SITE_HOST ?? domain,
      www: `${prefix}www.${domain}`,
      admin: `${prefix}admin.${domain}`,
      assets: `${prefix}assets.${domain}`,
      uploads: `${prefix}uploads.${domain}`,
      gameDomain: domain,
    },
    sampleGameKey: `${env.OUTSIDE_ACCESS_GAME_KEY_PREFIX ?? 'g'}check01`,
    connectTo:
      connectTo === undefined
        ? undefined
        : { address: connectTo.slice(0, separator), port: Number(connectTo.slice(separator + 1)) },
    quarantineBucket: env.OUTSIDE_ACCESS_QUARANTINE_BUCKET ?? 'zappyo-quarantine',
    quarantineKey: env.OUTSIDE_ACCESS_QUARANTINE_KEY,
    draftPageUrl: env.OUTSIDE_ACCESS_DRAFT_PAGE_URL,
    gameFileUrl: env.OUTSIDE_ACCESS_GAME_FILE_URL,
    players: parsePlayers(env.OUTSIDE_ACCESS_PLAYERS),
  };
}

/** The target of this run, from the process environment. */
export function readOutsideTarget(): OutsideTarget {
  return parseOutsideTarget({ ...process.env });
}
