import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  clearPlays,
  playsSnapshot,
  recordPlay,
  replacePlays,
  setPlaysRemote,
} from './recently-played-store';

const MONDAY = new Date('2026-12-14T10:00:00.000Z');
const TUESDAY = new Date('2026-12-15T10:00:00.000Z');

afterEach(() => {
  setPlaysRemote(null);
  window.localStorage.clear();
});

describe('recently played store', () => {
  it('sends a logged-in player’s new play and merges the account’s answer', async () => {
    const record = vi.fn(() =>
      Promise.resolve([
        { slug: 'b-game', playedAt: TUESDAY.toISOString() },
        { slug: 'other-device', playedAt: MONDAY.toISOString() },
      ]),
    );
    setPlaysRemote({ record });
    recordPlay('b-game', TUESDAY);
    expect(record.mock.calls).toEqual([[{ slug: 'b-game', playedAt: TUESDAY.toISOString() }]]);
    await vi.waitFor(() => {
      expect(playsSnapshot().map((play) => play.slug)).toEqual(['b-game', 'other-device']);
    });
  });

  it('keeps the play on the device when the account cannot take it', async () => {
    setPlaysRemote({ record: () => Promise.reject(new Error('offline')) });
    recordPlay('a-game', MONDAY);
    await Promise.resolve();
    expect(playsSnapshot()).toEqual([{ slug: 'a-game', playedAt: MONDAY.toISOString() }]);
  });

  it('merges the account’s list in and empties the device list, without sending anything', () => {
    const record = vi.fn(() => Promise.resolve([]));
    recordPlay('a-game', TUESDAY);
    setPlaysRemote({ record });
    replacePlays([
      { slug: 'a-game', playedAt: MONDAY.toISOString() },
      { slug: 'b-game', playedAt: MONDAY.toISOString() },
    ]);
    // The device's later time for a-game wins.
    expect(playsSnapshot()).toEqual([
      { slug: 'a-game', playedAt: TUESDAY.toISOString() },
      { slug: 'b-game', playedAt: MONDAY.toISOString() },
    ]);
    clearPlays();
    expect(playsSnapshot()).toEqual([]);
    expect(record).not.toHaveBeenCalled();
  });
});
