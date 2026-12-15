/**
 * Makes a downloaded sample build once per machine (`godot-sample.ts`, `unity-sample.ts`). Several test
 * processes may ask for it at once: one builds it, the others wait until its file exists. A folder serves as
 * the lock, because making a folder either succeeds or fails, even across processes.
 */
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Another process building the sample longer than this has died, and its lock is taken over. */
const STALE_LOCK_MS = 15 * 60_000;

/** Returns `target`, after calling `build(target)` if no process has made it yet. */
export function buildOnce(folder: string, target: string, build: (target: string) => void): string {
  mkdirSync(folder, { recursive: true });
  const lock = join(folder, 'build.lock');
  while (!existsSync(target)) {
    if (takeLock(lock)) {
      try {
        if (!existsSync(target)) {
          build(target);
        }
      } finally {
        rmSync(lock, { recursive: true, force: true });
      }
    } else {
      sleep(1_000);
    }
  }
  return target;
}

function takeLock(lock: string): boolean {
  try {
    mkdirSync(lock);
    return true;
  } catch {
    const since = statSync(lock, { throwIfNoEntry: false })?.mtimeMs;
    if (since !== undefined && Date.now() - since > STALE_LOCK_MS) {
      rmSync(lock, { recursive: true, force: true });
    }
    return false;
  }
}

function sleep(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}
