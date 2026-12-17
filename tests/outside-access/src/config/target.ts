/**
 * The stack the outside-access checks run against, read once from the environment (kyp/conventions.md
 * section 7). Every host is worked out from one domain, as the production proxy names them
 * (infrastructure/proxy/production/zappyo.conf.template):
 *
 *   OUTSIDE_ACCESS_DOMAIN=staging.zappyo.games pnpm --filter @zappyo/outside-access check:outside
 *
 * | Variable | Meaning |
 * |---|---|
 * | `OUTSIDE_ACCESS_DOMAIN` | Required. The main domain (`zappyo.games`, `staging.zappyo.games`) |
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
    readonly admin: string;
    readonly assets: string;
    readonly uploads: string;
    readonly gameDomain: string;
  };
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

const TargetEnvSchema = z.object({
  OUTSIDE_ACCESS_DOMAIN: z
    .string()
    .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'must be a domain such as staging.zappyo.games'),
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
  return {
    domain,
    hosts: {
      web: domain,
      admin: `admin.${domain}`,
      assets: `assets.${domain}`,
      uploads: `uploads.${domain}`,
      gameDomain: `play.${domain}`,
    },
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
