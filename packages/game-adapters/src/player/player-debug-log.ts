'use client';

/**
 * The admin preview's debug log (game-player.md section 13): every player event with the state after it,
 * every message from the game that passed the host's checks, every dropped message with its reason, and a
 * game that cannot be loaded at all. Give `log.events` to the player and draw `log.entries` with
 * `PlayerDebugLogList`.
 */
import type { ZappyoMessage } from '@zappyo/game-sdk';
import { useCallback, useMemo, useRef, useState } from 'react';

import type { HostDropReason } from '../messaging/host-messenger.js';
import type { PlayerProblem } from './player-controller.js';
import type { PlayerEvent, PlayerSnapshot } from './player-machine.js';
import type { GamePlayerEvents } from './use-game-player.js';

/** Where an entry came from: the player itself, the game, or a message the host dropped. */
export type DebugLogSource = 'player' | 'game' | 'dropped';

export interface DebugLogEntry {
  /** Unique within one log, for React keys. */
  readonly id: number;
  readonly source: DebugLogSource;
  /** Milliseconds since the log started. */
  readonly atMs: number;
  readonly text: string;
}

export interface PlayerDebugLog {
  /** Oldest first, at most `limit`. */
  readonly entries: readonly DebugLogEntry[];
  /** Give these to the player (`useGamePlayer` or `GamePlayer`). */
  readonly events: Required<
    Pick<GamePlayerEvents, 'onEvent' | 'onMessage' | 'onDrop' | 'onProblem'>
  >;
  readonly clear: () => void;
}

export interface PlayerDebugLogOptions {
  /** How many entries are kept; older ones are forgotten. */
  readonly limit?: number;
  /** For tests: the clock, in milliseconds. */
  readonly now?: () => number;
}

export const DEFAULT_DEBUG_LOG_LIMIT = 200;
/** A message's payload is shown up to this many characters. */
const PAYLOAD_PREVIEW_LENGTH = 120;

function seconds(milliseconds: number): string {
  return `${(milliseconds / 1000).toFixed(1)} s`;
}

/** One line for a player event, ending with the state the player moved to. */
export function describePlayerEvent(event: PlayerEvent, snapshot: PlayerSnapshot): string {
  const what = ((): string => {
    switch (event.type) {
      case 'play-click':
        return 'Play pressed';
      case 'unsupported':
        return `Cannot run here (${event.reason})`;
      case 'rotate-needed':
        return 'Waiting for the device to be turned';
      case 'rotated':
        return 'Device turned';
      case 'pre-game-ad':
        return 'Pre-game ad';
      case 'load-start':
        return `Frame ${event.loadCount} loading (${event.cause})`;
      case 'ready':
        return `Ready after ${seconds(event.loadMs)}`;
      case 'timeout':
        return `Not ready after ${event.seconds} s`;
      case 'error':
        return `Error while ${event.during} (${event.reason})`;
      case 'session-end':
        return `Session ended after ${seconds(event.durationMs)} (${event.cause})`;
    }
  })();
  return `${what} → ${snapshot.state}`;
}

/** One line for a message from the game: its type and the start of its payload. */
export function describeGameMessage(message: ZappyoMessage): string {
  const payload = JSON.stringify(message.payload);
  const shown =
    payload.length > PAYLOAD_PREVIEW_LENGTH
      ? `${payload.slice(0, PAYLOAD_PREVIEW_LENGTH)}…`
      : payload;
  return payload === '{}' ? message.type : `${message.type} ${shown}`;
}

/** One line for a dropped message: the reason, and its type when it said one. */
export function describeDroppedMessage(reason: HostDropReason, data: unknown): string {
  const type =
    typeof data === 'object' && data !== null && 'type' in data && typeof data.type === 'string'
      ? data.type.slice(0, 64)
      : null;
  return type === null ? reason : `${reason} (${type})`;
}

export function describeProblem(problem: PlayerProblem): string {
  return `Cannot load the game (${problem})`;
}

const PAGE_CLOCK = (): number => performance.now();

export function usePlayerDebugLog(options: PlayerDebugLogOptions = {}): PlayerDebugLog {
  const { limit = DEFAULT_DEBUG_LOG_LIMIT, now = PAGE_CLOCK } = options;
  const [entries, setEntries] = useState<readonly DebugLogEntry[]>([]);
  const [startedAt] = useState(now);
  const nextId = useRef(1);

  const add = useCallback(
    (source: DebugLogSource, text: string) => {
      const entry: DebugLogEntry = { id: nextId.current, source, atMs: now() - startedAt, text };
      nextId.current += 1;
      setEntries((current) => [...current, entry].slice(-limit));
    },
    [limit, now, startedAt],
  );

  const events = useMemo<PlayerDebugLog['events']>(
    () => ({
      onEvent: (event, snapshot) => {
        add('player', describePlayerEvent(event, snapshot));
      },
      onMessage: (message) => {
        add('game', describeGameMessage(message));
      },
      onDrop: (reason, data) => {
        add('dropped', describeDroppedMessage(reason, data));
      },
      onProblem: (problem) => {
        add('player', describeProblem(problem));
      },
    }),
    [add],
  );

  const clear = useCallback(() => {
    setEntries([]);
  }, []);

  return { entries, events, clear };
}
