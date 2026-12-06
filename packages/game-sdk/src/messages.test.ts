import { describe, expect, it } from 'vitest';

import {
  createMessage,
  jsonByteLength,
  knownCapabilities,
  LIFECYCLE_TYPES,
  MAX_ERROR_MESSAGE_LENGTH,
  MAX_MESSAGE_BYTES,
  MAX_PROGRESS_BYTES,
  MESSAGE_DEFINITIONS,
  MESSAGE_TYPES,
  needsRequestId,
  parseMessage,
  PROTOCOL_VERSION,
  REQUEST_ANSWERS,
  requiredCapability,
  SDK_CAPABILITIES,
  type MessageDirection,
  type MessagePayload,
  type MessageType,
  type ZappyoMessage,
} from './messages.js';

const SESSION = 'session_0123456789';
const REQUEST = 'request_01';

/** A valid payload of every type; `satisfies` makes the list complete. */
const EXAMPLES = {
  sdk_hello: { sdkVersion: '1.0.0' },
  host_init: { capabilities: ['LIFECYCLE', 'PROGRESS'], protocolVersion: 1 },
  loading_progress: { percent: 42.5 },
  game_ready: {},
  game_started: {},
  game_paused: {},
  game_resumed: {},
  game_over: { score: 1200 },
  ad_request: { adType: 'interstitial' },
  ad_result: { status: 'shown', rewarded: false },
  progress_save: { data: { level: 3, items: ['sword', null], done: false } },
  progress_saved: { ok: true },
  progress_load: {},
  progress_loaded: { data: null },
  host_pause: { reason: 'ad' },
  host_resume: { reason: 'visibility' },
  host_mute: { muted: true },
  fatal_error: { message: 'WebGL context lost' },
} satisfies { [Type in MessageType]: MessagePayload<Type> };

const TYPES = Object.keys(EXAMPLES).filter((type): type is MessageType =>
  Object.hasOwn(MESSAGE_DEFINITIONS, type),
);

/** A raw message as it would arrive, before any check. */
function raw(type: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const definition: unknown = Reflect.get(MESSAGE_DEFINITIONS, type);
  const direction: unknown =
    typeof definition === 'object' && definition !== null
      ? Reflect.get(definition, 'direction')
      : 'game-to-host';
  return {
    channel: 'zappyo',
    version: 1,
    direction,
    type,
    sessionId: SESSION,
    requestId: REQUEST,
    payload: Object.hasOwn(EXAMPLES, type) ? Reflect.get(EXAMPLES, type) : {},
    ...overrides,
  };
}

function directionOf(type: MessageType): MessageDirection {
  return MESSAGE_DEFINITIONS[type].direction;
}

function reasonOf(data: unknown, direction: MessageDirection = 'game-to-host') {
  const result = parseMessage(data, direction);
  return result.ok ? 'ok' : result.reason;
}

describe('the message list', () => {
  it('has an example of every type, and each definition carries its own type', () => {
    expect([...TYPES].sort()).toEqual([...MESSAGE_TYPES].sort());
    for (const type of TYPES) {
      const parsed = MESSAGE_DEFINITIONS[type].schema.safeParse(raw(type));
      expect(parsed.success, type).toBe(true);
      expect(parsed.data?.type).toBe(type);
    }
  });

  it('matches the table in game-player.md section 10', () => {
    const gameToHost = TYPES.filter((type) => directionOf(type) === 'game-to-host');
    expect(gameToHost.sort()).toEqual(
      [
        'sdk_hello',
        'loading_progress',
        'game_ready',
        'game_started',
        'game_paused',
        'game_resumed',
        'game_over',
        'ad_request',
        'progress_save',
        'progress_load',
        'fatal_error',
      ].sort(),
    );
  });

  it('pairs every request with an answer that goes the other way', () => {
    for (const [request, answer] of Object.entries(REQUEST_ANSWERS)) {
      expect(TYPES).toContain(request);
      expect(TYPES).toContain(answer);
      const requestType = TYPES.find((type) => type === request);
      const answerType = TYPES.find((type) => type === answer);
      if (requestType === undefined || answerType === undefined) {
        throw new Error('Both types exist.');
      }
      expect(directionOf(requestType)).toBe('game-to-host');
      expect(directionOf(answerType)).toBe('host-to-game');
      expect(needsRequestId(requestType)).toBe(true);
      expect(needsRequestId(answerType)).toBe(true);
    }
    expect(needsRequestId('game_ready')).toBe(false);
    expect(needsRequestId('sdk_hello')).toBe(false);
  });
});

describe('parseMessage', () => {
  it.each(TYPES)('accepts a valid %s in its own direction', (type) => {
    const result = parseMessage(raw(type), directionOf(type));
    expect(result).toMatchObject({ ok: true, message: { type, payload: EXAMPLES[type] } });
  });

  it('accepts sdk_hello without a session id, and messages without a request id when none is needed', () => {
    expect(reasonOf(raw('sdk_hello', { sessionId: undefined, requestId: undefined }))).toBe('ok');
    expect(reasonOf(raw('game_ready', { requestId: undefined }))).toBe('ok');
  });

  it.each([
    ['a string', 'hello'],
    ['null', null],
    ['a number', 7],
    ['another channel', { ...raw('game_ready'), channel: 'other' }],
    ['no channel', { type: 'game_ready' }],
  ])('ignores %s as not ours', (_name, data) => {
    expect(reasonOf(data)).toBe('not-zappyo');
  });

  it('drops a message larger than the limit before reading it', () => {
    const big = raw('fatal_error', { payload: { message: 'x'.repeat(MAX_MESSAGE_BYTES) } });
    expect(reasonOf(big)).toBe('too-large');
    // Multi-byte text is measured in bytes, not characters.
    const wide = raw('fatal_error', { padding: 'é'.repeat(MAX_MESSAGE_BYTES / 2) });
    expect(reasonOf(wide)).toBe('too-large');
  });

  it('drops a message that cannot be measured as JSON', () => {
    const cyclic: Record<string, unknown> = raw('game_ready');
    cyclic.self = cyclic;
    expect(reasonOf(cyclic)).toBe('too-large');
    expect(reasonOf(raw('game_ready', { payload: { big: 1n } }))).toBe('too-large');
  });

  it.each([
    ['a version that is not a whole number', { version: 1.5 }],
    ['a missing version', { version: undefined }],
    ['an unknown direction', { direction: 'sideways' }],
    ['a type that is not snake_case', { type: 'GameReady' }],
    ['a payload that is not an object', { payload: 'ready' }],
    ['a missing payload', { payload: undefined }],
    ['a session id with unsafe characters', { sessionId: 'abc<script>' }],
    ['a short session id', { sessionId: 'abc' }],
    ['a request id that is too long', { requestId: 'r'.repeat(65) }],
  ])('drops %s as a bad envelope', (_name, overrides) => {
    expect(reasonOf(raw('game_ready', overrides))).toBe('bad-envelope');
  });

  it('drops a version it does not speak', () => {
    expect(reasonOf(raw('game_ready', { version: 2 }))).toBe('unsupported-version');
    expect(reasonOf(raw('game_ready', { version: PROTOCOL_VERSION }))).toBe('ok');
  });

  it('drops an unknown type, also one named like an object property', () => {
    expect(reasonOf(raw('game_won'))).toBe('unknown-type');
    expect(reasonOf(raw('constructor'))).toBe('unknown-type');
    expect(reasonOf(raw('to_string'))).toBe('unknown-type');
  });

  it('drops a message sent the wrong way', () => {
    // A game pretending to be the host.
    expect(reasonOf(raw('host_init'), 'game-to-host')).toBe('wrong-direction');
    expect(reasonOf(raw('host_init', { direction: 'game-to-host' }), 'game-to-host')).toBe(
      'wrong-direction',
    );
    // The envelope says game-to-host, but the host is parsing what it receives from the host side.
    expect(reasonOf(raw('game_ready'), 'host-to-game')).toBe('wrong-direction');
    // A game-to-host type whose envelope claims the other direction.
    expect(reasonOf(raw('game_ready', { direction: 'host-to-game' }), 'game-to-host')).toBe(
      'wrong-direction',
    );
  });

  it('drops a message without a session id after the handshake', () => {
    expect(reasonOf(raw('game_ready', { sessionId: undefined }))).toBe('missing-session-id');
    expect(reasonOf(raw('host_init', { sessionId: undefined }), 'host-to-game')).toBe(
      'missing-session-id',
    );
  });

  it('drops a request or an answer without a request id', () => {
    expect(reasonOf(raw('ad_request', { requestId: undefined }))).toBe('missing-request-id');
    expect(reasonOf(raw('progress_loaded', { requestId: undefined }), 'host-to-game')).toBe(
      'missing-request-id',
    );
  });

  it.each<[string, MessageType, unknown]>([
    ['a progress over 100', 'loading_progress', { percent: 101 }],
    ['a negative progress', 'loading_progress', { percent: -1 }],
    ['a progress that is not a number', 'loading_progress', { percent: '50' }],
    ['an endless score', 'game_over', { score: Infinity }],
    ['a score that is not a number', 'game_over', { score: Number.NaN }],
    ['an unknown ad type', 'ad_request', { adType: 'banner' }],
    ['an SDK version that is not a version', 'sdk_hello', { sdkVersion: 'latest' }],
    ['a missing SDK version', 'sdk_hello', {}],
    [
      'an error text over the limit',
      'fatal_error',
      { message: 'x'.repeat(MAX_ERROR_MESSAGE_LENGTH + 1) },
    ],
    ['progress larger than the limit', 'progress_save', { data: 'x'.repeat(MAX_PROGRESS_BYTES) }],
    ['progress that is not JSON', 'progress_save', { data: undefined }],
  ])('drops %s as a bad payload', (_name, type, payload) => {
    expect(reasonOf(raw(type, { payload }))).toBe('bad-payload');
  });

  it('drops host answers with a bad payload', () => {
    expect(reasonOf(raw('ad_result', { payload: { status: 'shown' } }), 'host-to-game')).toBe(
      'bad-payload',
    );
    expect(
      reasonOf(
        raw('host_init', { payload: { capabilities: Array(17).fill('X'), protocolVersion: 1 } }),
        'host-to-game',
      ),
    ).toBe('bad-payload');
  });

  it('keeps progress up to the limit, measured in bytes', () => {
    // `"…"` adds two bytes of quotes.
    const fits = 'x'.repeat(MAX_PROGRESS_BYTES - 2);
    expect(reasonOf(raw('progress_save', { payload: { data: fits } }))).toBe('ok');
    expect(reasonOf(raw('progress_save', { payload: { data: `${fits}x` } }))).toBe('bad-payload');
    // "€" is three bytes in UTF-8: well under the limit in characters, over it in bytes.
    const euros = '€'.repeat(Math.ceil(MAX_PROGRESS_BYTES / 3));
    expect(euros.length).toBeLessThan(MAX_PROGRESS_BYTES);
    expect(reasonOf(raw('progress_save', { payload: { data: euros } }))).toBe('bad-payload');
  });

  it('drops payload fields it does not know, so a newer SDK can add optional ones', () => {
    const result = parseMessage(
      raw('game_over', { payload: { score: 5, level: 'new field' } }),
      'game-to-host',
    );
    expect(result).toEqual({
      ok: true,
      message: {
        channel: 'zappyo',
        version: 1,
        direction: 'game-to-host',
        type: 'game_over',
        sessionId: SESSION,
        requestId: REQUEST,
        payload: { score: 5 },
      },
    });
  });

  it('never throws, whatever it is given', () => {
    const odd: unknown[] = [
      undefined,
      Symbol('x'),
      () => 1,
      new Proxy({}, { get: () => 'zappyo' }),
      Object.create(null),
      {
        channel: 'zappyo',
        toJSON: () => {
          throw new Error('boom');
        },
      },
    ];
    for (const data of odd) {
      expect(() => parseMessage(data, 'game-to-host')).not.toThrow();
      expect(parseMessage(data, 'game-to-host').ok).toBe(false);
    }
  });
});

describe('createMessage', () => {
  it.each(TYPES)('builds a %s that parseMessage accepts', (type) => {
    const message = createMessage(type, EXAMPLES[type], { sessionId: SESSION, requestId: REQUEST });
    expect(message).toMatchObject({
      channel: 'zappyo',
      version: PROTOCOL_VERSION,
      direction: directionOf(type),
      type,
    });
    expect(parseMessage(message, directionOf(type))).toEqual({ ok: true, message });
  });

  it('leaves out the ids it is not given', () => {
    expect(createMessage('sdk_hello', { sdkVersion: '1.0.0' })).toEqual({
      channel: 'zappyo',
      version: 1,
      direction: 'game-to-host',
      type: 'sdk_hello',
      payload: { sdkVersion: '1.0.0' },
    });
  });

  it('refuses to build a message the other side would drop', () => {
    expect(() =>
      createMessage(
        'progress_save',
        { data: 'x'.repeat(MAX_PROGRESS_BYTES) },
        { sessionId: SESSION },
      ),
    ).toThrow();
    expect(() => createMessage('game_ready', {}, { sessionId: 'bad id!' })).toThrow();
  });
});

describe('capabilities', () => {
  function messageOf(type: MessageType, payload?: unknown): ZappyoMessage {
    const result = parseMessage(
      raw(type, payload === undefined ? {} : { payload }),
      directionOf(type),
    );
    if (!result.ok) {
      throw new Error(`The example ${type} is valid.`);
    }
    return result.message;
  }

  it('maps each gated message to its capability', () => {
    expect(requiredCapability(messageOf('ad_request', { adType: 'interstitial' }))).toBe(
      'ADS_INTERSTITIAL',
    );
    expect(requiredCapability(messageOf('ad_request', { adType: 'rewarded' }))).toBe(
      'ADS_REWARDED',
    );
    expect(requiredCapability(messageOf('progress_save'))).toBe('PROGRESS');
    expect(requiredCapability(messageOf('progress_load'))).toBe('PROGRESS');
  });

  it('lets every game send the other game messages; lifecycle is only recorded with LIFECYCLE', () => {
    const gated = ['ad_request', 'progress_save', 'progress_load'];
    const free = TYPES.filter(
      (type) => directionOf(type) === 'game-to-host' && !gated.includes(type),
    );
    for (const type of free) {
      expect(requiredCapability(messageOf(type)), type).toBeNull();
    }
    expect([...LIFECYCLE_TYPES]).toEqual(
      expect.arrayContaining(['game_ready', 'game_started', 'game_over']),
    );
    expect(SDK_CAPABILITIES).toContain('LIFECYCLE');
  });

  it('gives every capability but LIFECYCLE a message that needs it', () => {
    const examples: ZappyoMessage[] = [
      messageOf('ad_request', { adType: 'interstitial' }),
      messageOf('ad_request', { adType: 'rewarded' }),
      messageOf('progress_save'),
    ];
    const used = new Set(examples.map(requiredCapability));
    for (const capability of SDK_CAPABILITIES.filter((name) => name !== 'LIFECYCLE')) {
      expect(used, capability).toContain(capability);
    }
  });

  it('keeps only the capabilities this SDK knows, in its own order', () => {
    expect(knownCapabilities(['PROGRESS', 'FUTURE_FEATURE', 'ADS_REWARDED'])).toEqual([
      'ADS_REWARDED',
      'PROGRESS',
    ]);
    expect(knownCapabilities([])).toEqual([]);
  });
});

describe('jsonByteLength', () => {
  it('measures UTF-8 JSON, and gives null for what is not JSON', () => {
    expect(jsonByteLength({ a: 'é' })).toBe('{"a":"é"}'.length + 1);
    expect(jsonByteLength(undefined)).toBeNull();
    expect(jsonByteLength(1n)).toBeNull();
  });
});
