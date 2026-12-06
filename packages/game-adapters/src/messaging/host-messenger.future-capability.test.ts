/**
 * Version 1 gates only requests behind a capability. If a later version gates a message that is not a
 * request, the host must still drop it, and must not invent an answer for it.
 */
import type * as GameSdk from '@zappyo/game-sdk';
import { describe, expect, it, vi } from 'vitest';

import { createHostMessenger, type MessageEventLike } from './host-messenger.js';

vi.mock('@zappyo/game-sdk', async (importOriginal) => {
  const original = await importOriginal<typeof GameSdk>();
  return {
    ...original,
    requiredCapability: (message: GameSdk.ZappyoMessage) =>
      message.type === 'game_over' ? 'PROGRESS' : original.requiredCapability(message),
  };
});

describe('a capability on a message that is not a request', () => {
  it('drops the message without answering it', () => {
    const listeners: Array<(event: MessageEventLike) => void> = [];
    const posted: unknown[] = [];
    const game = { postMessage: (message: unknown) => posted.push(message) };
    const received: unknown[] = [];
    const dropped: string[] = [];
    createHostMessenger({
      host: {
        addEventListener: (_type, listener) => listeners.push(listener),
        removeEventListener: () => undefined,
      },
      gameWindow: () => game,
      gameOrigin: 'https://g7k2m9xq4.play.zappyo.games',
      capabilities: [],
      sessionId: 'session_0123456789',
      onMessage: (message) => received.push(message),
      onDrop: (reason) => dropped.push(reason),
    });
    const data = {
      channel: 'zappyo',
      version: 1,
      direction: 'game-to-host',
      type: 'game_over',
      sessionId: 'session_0123456789',
      payload: {},
    };
    listeners.forEach((listener) => {
      listener({ origin: 'https://g7k2m9xq4.play.zappyo.games', source: game, data });
    });
    expect(dropped).toEqual(['missing-capability']);
    expect(received).toEqual([]);
    expect(posted).toEqual([]);
  });
});
