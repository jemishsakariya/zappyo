/**
 * The readiness check: can this API instance serve requests right now? Each dependency the API needs
 * (database, Redis, storage) adds one check. A check that fails or takes too long marks it down.
 */
export interface ReadinessCheck {
  name: string;
  check: () => Promise<unknown>;
}

export type DependencyState = 'ok' | 'down';

export interface Readiness {
  isReady: boolean;
  dependencies: Record<string, DependencyState>;
}

/** A dependency that does not answer within this time counts as down. */
const CHECK_TIMEOUT_MS = 2_000;

async function runCheck({ check }: ReadinessCheck, timeoutMs: number): Promise<DependencyState> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<DependencyState>((resolve) => {
    timer = setTimeout(() => resolve('down'), timeoutMs);
  });
  const result = check().then(
    (): DependencyState => 'ok',
    (): DependencyState => 'down',
  );
  try {
    return await Promise.race([result, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function checkReadiness(
  checks: readonly ReadinessCheck[],
  timeoutMs = CHECK_TIMEOUT_MS,
): Promise<Readiness> {
  const states = await Promise.all(checks.map((check) => runCheck(check, timeoutMs)));
  const dependencies = Object.fromEntries(
    checks.map((check, index) => [check.name, states[index] ?? 'down']),
  );
  return { isReady: states.every((state) => state === 'ok'), dependencies };
}
