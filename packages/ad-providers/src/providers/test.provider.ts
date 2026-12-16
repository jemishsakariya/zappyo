/**
 * `test` (P5-FE-01): deterministic fake ads for test mode, development and automated tests. It loads no
 * third-party code and makes no network request. It can be told any outcome for display, interstitial and
 * rewarded, through its configuration (`load`) or at any time with `setOutcomes`, so a browser test can force
 * every failure the website must survive.
 *
 * - A display fill waits `delayMs`, then draws a clearly labelled test box (`filled`), or answers the outcome
 *   it was told.
 * - An ad break draws a labelled box in the host's container, waits `delayMs`, then answers. A rewarded break
 *   told `shown` fires its reward callback before it answers; only that callback makes `rewarded` true.
 * - `timeout` makes it hang, so the caller's time limit is what answers (as with a provider that hangs).
 * - Without consent for ads it answers `no_consent`, as a real provider must.
 */
import { z } from 'zod';

import { delay, SYSTEM_SCHEDULER, type AdScheduler } from '../timeout.js';
import {
  AD_BREAK_OUTCOMES,
  DISPLAY_OUTCOMES,
  type AdBreakRequest,
  type AdBreakResult,
  type AdProviderAdapter,
  type DisplayFillResult,
  type DisplaySlotRequest,
} from '../types.js';

/** How long the test provider takes before it answers, unless told otherwise. */
export const TEST_AD_DEFAULT_DELAY_MS = 300;
/** The longest delay it may be told, so a test can never wait for ever by mistake. */
export const TEST_AD_MAX_DELAY_MS = 30_000;

export const TestProviderConfigSchema = z.strictObject({
  display: z.enum(DISPLAY_OUTCOMES).default('filled'),
  interstitial: z.enum(AD_BREAK_OUTCOMES).default('shown'),
  rewarded: z.enum(AD_BREAK_OUTCOMES).default('shown'),
  delayMs: z.number().int().min(0).max(TEST_AD_MAX_DELAY_MS).default(TEST_AD_DEFAULT_DELAY_MS),
});

/** What the test provider answers, and after how long. */
export type TestProviderConfig = z.infer<typeof TestProviderConfigSchema>;

/** The test provider: the common adapter, plus a way to change its answers at any time. */
export interface TestAdProvider extends AdProviderAdapter {
  /** Changes the answers for the next requests; the rest stay as they were. */
  readonly setOutcomes: (changes: Partial<TestProviderConfig>) => void;
  readonly getOutcomes: () => TestProviderConfig;
}

/** Marks what the adapter drew, so `clear` removes only that. */
const TEST_AD_ATTRIBUTE = 'data-test-ad';

/** A dashed, labelled box filling its parent: it can never be mistaken for a real ad. */
function drawTestBox(document: Document, label: string, kind: string): HTMLElement {
  const box = document.createElement('div');
  box.setAttribute(TEST_AD_ATTRIBUTE, kind);
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', label);
  box.textContent = label;
  box.style.display = 'flex';
  box.style.alignItems = 'center';
  box.style.justifyContent = 'center';
  box.style.width = '100%';
  box.style.height = '100%';
  box.style.boxSizing = 'border-box';
  box.style.border = '2px dashed currentColor';
  box.style.font = '600 12px/1.2 monospace';
  box.style.textAlign = 'center';
  return box;
}

/** A promise that never settles: the `timeout` answer. */
function hang<Value>(): Promise<Value> {
  return new Promise<Value>(() => undefined);
}

export interface TestAdProviderOptions {
  readonly config?: Partial<TestProviderConfig>;
  readonly schedule?: AdScheduler;
}

/** Creates the `test` adapter. */
export function createTestAdProvider(options: TestAdProviderOptions = {}): TestAdProvider {
  const schedule = options.schedule ?? SYSTEM_SCHEDULER;
  let outcomes: TestProviderConfig = TestProviderConfigSchema.parse(options.config ?? {});

  async function fillDisplay(
    target: HTMLElement,
    slot: DisplaySlotRequest,
  ): Promise<DisplayFillResult> {
    const { display, delayMs } = outcomes;
    if (!slot.consent.adsAllowed) {
      return { outcome: 'no_consent' };
    }
    if (display === 'timeout') {
      return hang();
    }
    await delay(delayMs, schedule);
    if (display !== 'filled') {
      return { outcome: display };
    }
    const size = `${String(slot.width)}×${String(slot.height)}`;
    target.replaceChildren(
      drawTestBox(target.ownerDocument, `Test ad · ${slot.placementKey} · ${size}`, 'display'),
    );
    return { outcome: 'filled' };
  }

  async function showAdBreak(request: AdBreakRequest): Promise<AdBreakResult> {
    const outcome = request.format === 'REWARDED' ? outcomes.rewarded : outcomes.interstitial;
    if (!request.consent.adsAllowed) {
      return { outcome: 'no_consent', rewarded: false };
    }
    if (outcome === 'timeout') {
      return hang();
    }
    const { container } = request;
    const label = request.format === 'REWARDED' ? 'Test rewarded ad' : 'Test interstitial ad';
    let box: HTMLElement | null = null;
    if (container !== undefined) {
      box = drawTestBox(container.ownerDocument, label, 'break');
      container.replaceChildren(box);
    }
    let isRewarded = false;
    /** The provider's reward callback: the only place a reward comes from. */
    const onReward = (): void => {
      isRewarded = true;
    };
    await delay(outcomes.delayMs, schedule);
    box?.remove();
    if (outcome === 'shown' && request.format === 'REWARDED') {
      onReward();
    }
    return { outcome, rewarded: isRewarded };
  }

  return {
    name: 'test',
    formats: ['DISPLAY', 'INTERSTITIAL', 'REWARDED'],
    load: (config) => {
      if (config === undefined || config === null) {
        return Promise.resolve({ outcome: 'loaded' });
      }
      const parsed = TestProviderConfigSchema.safeParse(config);
      if (!parsed.success) {
        return Promise.resolve({ outcome: 'error', detail: 'invalid-config' });
      }
      outcomes = parsed.data;
      return Promise.resolve({ outcome: 'loaded' });
    },
    fillDisplay,
    showAdBreak,
    clear: (target) => {
      for (const drawn of target.querySelectorAll(`[${TEST_AD_ATTRIBUTE}]`)) {
        drawn.remove();
      }
    },
    setOutcomes: (changes) => {
      outcomes = TestProviderConfigSchema.parse({ ...outcomes, ...changes });
    },
    getOutcomes: () => outcomes,
  };
}
