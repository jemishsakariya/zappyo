/**
 * Wait until a service answers: call `check` until it resolves, or give up after `timeoutMs` with the
 * last reason it failed. Used by `pnpm run setup` while Docker services are still starting.
 */
export interface WaitOptions {
  timeoutMs?: number;
  intervalMs?: number;
  /** For tests: the clock and the pause between tries. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitFor(
  serviceName: string,
  check: () => Promise<unknown>,
  { timeoutMs = 60_000, intervalMs = 1_000, now = Date.now, sleep = pause }: WaitOptions = {},
): Promise<void> {
  const deadline = now() + timeoutMs;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (now() >= deadline) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(
          `${serviceName} did not answer within ${String(timeoutMs / 1000)} seconds: ${reason}. ` +
            'Is `docker compose up -d --wait` running?',
          { cause: error },
        );
      }
      await sleep(intervalMs);
    }
  }
}
