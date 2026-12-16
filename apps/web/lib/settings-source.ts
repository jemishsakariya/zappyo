/**
 * A value the proxy reads from the API's public settings and keeps in the process's memory
 * (kyp/frontend/routing-and-rendering.md section 8). `proxy.ts` runs for every page, so it never calls
 * the API on its own: each value is asked for at most once per `maxAgeMs`. Used for the trusted external
 * domains (`external-frame-sources.ts`) and the maintenance switch (`maintenance.ts`). Kept free of
 * server-only imports, like `security-headers.ts`.
 */

export interface SettingsSource<Value> {
  /** The value, from memory while it is fresh; one request at a time asks the API. */
  readonly current: () => Promise<Value>;
}

export interface SettingsSourceOptions<Value> {
  readonly load: () => Promise<Value>;
  readonly maxAgeMs: number;
  /** What `current` answers while the API has never answered. */
  readonly initial: Value;
  readonly now?: () => number;
}

/**
 * Keeps the value for `maxAgeMs`. When the API cannot be read, the last value is kept (`initial` at first)
 * until the next try, so a down API slows one page per period, not every page.
 */
export function createSettingsSource<Value>(
  options: SettingsSourceOptions<Value>,
): SettingsSource<Value> {
  const now = options.now ?? (() => Date.now());
  let cached: { value: Value; readAt: number } | undefined;
  let pending: Promise<Value> | undefined;

  async function refresh(): Promise<Value> {
    let value = cached?.value ?? options.initial;
    try {
      value = await options.load();
    } catch {
      // Keep the last value: the API may be restarting, and the next period asks again.
    }
    cached = { value, readAt: now() };
    pending = undefined;
    return value;
  }

  return {
    current: () => {
      if (cached !== undefined && now() - cached.readAt < options.maxAgeMs) {
        return Promise.resolve(cached.value);
      }
      pending ??= refresh();
      return pending;
    },
  };
}
