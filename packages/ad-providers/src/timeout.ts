/**
 * The one time limit every ad call shares (ads-and-consent.md section 4: "a provider that hangs counts as
 * `timeout`"). Time is replaceable so tests run without waiting.
 */

/** Schedules a call; returns the function that cancels it. */
export type AdScheduler = (callback: () => void, milliseconds: number) => () => void;

/** The browser's timers. */
export const SYSTEM_SCHEDULER: AdScheduler = (callback, milliseconds) => {
  const handle = setTimeout(callback, milliseconds);
  return () => {
    clearTimeout(handle);
  };
};

/**
 * Resolves with the work's value, or with `onTimeout()` when the work has not settled after `milliseconds`.
 * A rejection of the work is passed on; a late value after the timeout is ignored.
 */
export function withTimeout<Value>(
  work: Promise<Value>,
  milliseconds: number,
  onTimeout: () => Value,
  schedule: AdScheduler = SYSTEM_SCHEDULER,
): Promise<Value> {
  return new Promise<Value>((resolve, reject) => {
    let isSettled = false;
    const cancel = schedule(() => {
      if (isSettled) {
        return;
      }
      isSettled = true;
      resolve(onTimeout());
    }, milliseconds);
    work.then(
      (value) => {
        if (isSettled) {
          return;
        }
        isSettled = true;
        cancel();
        resolve(value);
      },
      (error: unknown) => {
        if (isSettled) {
          return;
        }
        isSettled = true;
        cancel();
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/** Waits `milliseconds` on the scheduler. */
export function delay(
  milliseconds: number,
  schedule: AdScheduler = SYSTEM_SCHEDULER,
): Promise<void> {
  return new Promise<void>((resolve) => {
    schedule(resolve, milliseconds);
  });
}
