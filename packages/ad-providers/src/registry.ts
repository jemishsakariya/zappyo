/**
 * The registry: the one way the website reaches a provider (ads-and-consent.md section 4). A caller names
 * the provider and gets a result back, without knowing which adapter ran. The registry adds what every
 * adapter needs and no adapter can promise alone:
 *
 * - an unknown provider, or one asked for a format it does not serve, is a result (`error`), never a throw;
 * - an adapter that throws or rejects resolves `error`; one that hangs resolves `timeout`, and a display
 *   slot that timed out is cleared so a late ad never appears in a collapsed box;
 * - every display fill and ad break is reported once through `onOutcome`, for our own counts.
 */
import type { AdFormat } from '@zappyo/validation';

import type { ConsentState } from './consent.js';
import { SYSTEM_SCHEDULER, withTimeout, type AdScheduler } from './timeout.js';
import type {
  AdBreakMoment,
  AdBreakOutcome,
  AdBreakRequest,
  AdBreakResult,
  AdLoadResult,
  AdProviderAdapter,
  AdProviderName,
  DisplayFillResult,
  DisplayOutcome,
  DisplaySlotRequest,
} from './types.js';

/** How long a display slot waits for its ad. */
export const DISPLAY_TIMEOUT_MS = 10_000;
/**
 * How long an ad break may take, the ad included. Shorter than the player's own guard and the SDK's
 * 120-second limit on `requestAd`, so the game always gets a real answer.
 */
export const AD_BREAK_TIMEOUT_MS = 90_000;
/** How long a provider's script may take to load. */
export const LOAD_TIMEOUT_MS = 10_000;

/** One display fill or ad break, as the outcome callback reports it. These are our numbers, not revenue. */
export interface AdOutcomeReport {
  readonly provider: string;
  readonly format: AdFormat;
  /** The placement, for a display slot; `null` for an ad break. */
  readonly placementKey: string | null;
  /** When the break was asked for; `null` for a display slot. */
  readonly moment: AdBreakMoment | null;
  readonly outcome: DisplayOutcome | AdBreakOutcome;
  readonly rewarded: boolean;
  readonly detail: string | null;
  readonly durationMs: number;
  readonly testMode: boolean;
}

/** Receives every outcome. It must not throw; an error it throws is reported without stopping the ad. */
export type AdOutcomeListener = (report: AdOutcomeReport) => void;

export interface AdProviderRegistryOptions {
  readonly adapters: readonly AdProviderAdapter[];
  readonly onOutcome?: AdOutcomeListener;
  readonly displayTimeoutMs?: number;
  readonly adBreakTimeoutMs?: number;
  readonly loadTimeoutMs?: number;
  readonly schedule?: AdScheduler;
  /** Milliseconds, for `durationMs`. */
  readonly now?: () => number;
}

export interface AdProviderRegistry {
  /** The adapter of that name, or `null`. */
  readonly get: (name: string) => AdProviderAdapter | null;
  readonly names: () => readonly AdProviderName[];
  readonly load: (name: string, config: unknown, consent: ConsentState) => Promise<AdLoadResult>;
  readonly fillDisplay: (
    name: string,
    target: HTMLElement,
    slot: DisplaySlotRequest,
  ) => Promise<DisplayFillResult>;
  readonly showAdBreak: (name: string, request: AdBreakRequest) => Promise<AdBreakResult>;
  /** Removes what the provider drew; does nothing for an unknown provider. */
  readonly clear: (name: string, target: HTMLElement) => void;
}

/** Runs one adapter call: a throw or rejection becomes `onError()`, a hang becomes `onTimeout()`. */
async function guarded<Result>(
  call: () => Promise<Result>,
  milliseconds: number,
  fallbacks: { onTimeout: () => Result; onError: () => Result },
  schedule: AdScheduler,
): Promise<Result> {
  try {
    // `then` also turns a synchronous throw inside `call` into a rejection.
    return await withTimeout(
      Promise.resolve().then(call),
      milliseconds,
      fallbacks.onTimeout,
      schedule,
    );
  } catch {
    return fallbacks.onError();
  }
}

/** Calls the listener without letting its error reach the ad's caller; the error is still reported. */
function notify(listener: AdOutcomeListener | undefined, report: AdOutcomeReport): void {
  try {
    listener?.(report);
  } catch (error) {
    queueMicrotask(() => {
      throw error;
    });
  }
}

/** Builds the registry over these adapters. Two adapters with one name are a programming error. */
export function createAdProviderRegistry(options: AdProviderRegistryOptions): AdProviderRegistry {
  const {
    adapters,
    onOutcome,
    displayTimeoutMs = DISPLAY_TIMEOUT_MS,
    adBreakTimeoutMs = AD_BREAK_TIMEOUT_MS,
    loadTimeoutMs = LOAD_TIMEOUT_MS,
    schedule = SYSTEM_SCHEDULER,
    now = () => Date.now(),
  } = options;
  const byName = new Map<string, AdProviderAdapter>();
  for (const adapter of adapters) {
    if (byName.has(adapter.name)) {
      throw new Error(`Two ad providers are named "${adapter.name}".`);
    }
    byName.set(adapter.name, adapter);
  }

  function get(name: string): AdProviderAdapter | null {
    return byName.get(name) ?? null;
  }

  async function fillDisplay(
    name: string,
    target: HTMLElement,
    slot: DisplaySlotRequest,
  ): Promise<DisplayFillResult> {
    const startedAt = now();
    const adapter = get(name);
    let result: DisplayFillResult;
    if (adapter === null) {
      result = { outcome: 'error', detail: 'unknown-provider' };
    } else if (!adapter.formats.includes('DISPLAY')) {
      result = { outcome: 'error', detail: 'format-not-served' };
    } else {
      result = await guarded(
        () => adapter.fillDisplay(target, slot),
        displayTimeoutMs,
        {
          onTimeout: () => ({ outcome: 'timeout' }),
          onError: () => ({ outcome: 'error', detail: 'adapter-threw' }),
        },
        schedule,
      );
      if (result.outcome === 'timeout' || result.detail === 'adapter-threw') {
        clearSafely(adapter, target);
      }
    }
    notify(onOutcome, {
      provider: name,
      format: 'DISPLAY',
      placementKey: slot.placementKey,
      moment: null,
      outcome: result.outcome,
      rewarded: false,
      detail: result.detail ?? null,
      durationMs: now() - startedAt,
      testMode: slot.testMode,
    });
    return result;
  }

  async function showAdBreak(name: string, request: AdBreakRequest): Promise<AdBreakResult> {
    const startedAt = now();
    const adapter = get(name);
    let result: AdBreakResult;
    if (adapter === null) {
      result = { outcome: 'error', rewarded: false, detail: 'unknown-provider' };
    } else if (adapter.showAdBreak === undefined || !adapter.formats.includes(request.format)) {
      result = { outcome: 'error', rewarded: false, detail: 'format-not-served' };
    } else {
      const show = adapter.showAdBreak.bind(adapter);
      const answered = await guarded(
        () => show(request),
        adBreakTimeoutMs,
        {
          onTimeout: (): AdBreakResult => ({ outcome: 'timeout', rewarded: false }),
          onError: (): AdBreakResult => ({
            outcome: 'error',
            rewarded: false,
            detail: 'adapter-threw',
          }),
        },
        schedule,
      );
      // A reward counts only with an ad that was shown: no adapter may grant one for a failure.
      result = { ...answered, rewarded: answered.outcome === 'shown' && answered.rewarded };
    }
    notify(onOutcome, {
      provider: name,
      format: request.format,
      placementKey: null,
      moment: request.moment,
      outcome: result.outcome,
      rewarded: result.rewarded,
      detail: result.detail ?? null,
      durationMs: now() - startedAt,
      testMode: request.testMode,
    });
    return result;
  }

  return {
    get,
    names: () => [...byName.values()].map((adapter) => adapter.name),
    load: async (name, config, consent) => {
      const adapter = get(name);
      if (adapter === null) {
        return { outcome: 'error', detail: 'unknown-provider' };
      }
      return guarded(
        () => adapter.load(config, consent),
        loadTimeoutMs,
        {
          onTimeout: (): AdLoadResult => ({ outcome: 'timeout' }),
          onError: (): AdLoadResult => ({ outcome: 'error', detail: 'adapter-threw' }),
        },
        schedule,
      );
    },
    fillDisplay,
    showAdBreak,
    clear: (name, target) => {
      const adapter = get(name);
      if (adapter !== null) {
        clearSafely(adapter, target);
      }
    },
  };
}

/** Clears the target; an adapter that throws while clearing still leaves an empty box. */
function clearSafely(adapter: AdProviderAdapter, target: HTMLElement): void {
  try {
    adapter.clear(target);
  } catch {
    target.replaceChildren();
  }
}
