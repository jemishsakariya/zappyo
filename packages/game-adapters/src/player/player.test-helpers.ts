/** Fakes shared by the player tests: a clock moved by hand and two browsers. */
import type { BrowserEnvironment } from '../checks/environment.js';
import type { PlayerClock } from './player-machine.js';

export interface ManualClock {
  readonly clock: PlayerClock;
  /** Moves time on and runs every timer that is due. */
  readonly advance: (milliseconds: number) => void;
  readonly liveTimers: () => number;
}

/** A clock the test moves by hand. */
export function manualClock(): ManualClock {
  let time = 0;
  const timers: Array<{ at: number; callback: () => void; isLive: boolean }> = [];
  const clock: PlayerClock = {
    now: () => time,
    schedule(callback, milliseconds) {
      const timer = { at: time + milliseconds, callback, isLive: true };
      timers.push(timer);
      return () => {
        timer.isLive = false;
      };
    },
  };
  return {
    clock,
    advance: (milliseconds: number) => {
      time += milliseconds;
      for (const timer of timers) {
        if (timer.isLive && timer.at <= time) {
          timer.isLive = false;
          timer.callback();
        }
      }
    },
    liveTimers: () => timers.filter((timer) => timer.isLive).length,
  };
}

/** A desktop browser that can run anything. */
export const DESKTOP: BrowserEnvironment = {
  deviceType: 'DESKTOP',
  hasKeyboard: true,
  webgl: 'webgl2',
  hasWebAssembly: true,
  orientation: 'LANDSCAPE',
  isOnline: true,
};

/** A phone held upright. */
export const PHONE: BrowserEnvironment = {
  ...DESKTOP,
  deviceType: 'PHONE',
  hasKeyboard: false,
  orientation: 'PORTRAIT',
};
