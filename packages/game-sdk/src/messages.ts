/**
 * The `postMessage` protocol between a game and the Zappyo player, version 1 (kyp/frontend/game-player.md
 * section 10). One definition of every message, imported by the SDK inside the game and by the host side of
 * the player (`packages/game-adapters`).
 *
 * - Every message has the same envelope: `channel` `"zappyo"`, `version`, `direction`, `type`, `sessionId`
 *   (on everything but `sdk_hello`), `requestId` (on a request and its answer) and an object `payload`.
 * - Each type has one direction, one payload schema and, for some, a capability the game must have.
 * - `parseMessage` checks everything a message carries by itself and says why it dropped one. The checks
 *   that need the player (origin, source window, the session id's value, the game's capabilities, the rate
 *   limit) are the host's (P2-FE-05).
 * - Payloads drop fields they do not know instead of failing, so a newer SDK can add an optional field
 *   without breaking an older host (section 10, "Versioning").
 *
 * Built on `zod/mini`, the small build of Zod 4, because the SDK is bundled into one script a game loads
 * (decision FE-0015).
 */
import * as z from 'zod/mini';

/** Every message carries this channel; anything else on `postMessage` is not ours. */
export const PROTOCOL_CHANNEL = 'zappyo';
/** The protocol version this code speaks. */
export const PROTOCOL_VERSION = 1;
/** Versions this code accepts. A breaking change adds one here and keeps the previous one for a while. */
export const SUPPORTED_PROTOCOL_VERSIONS: readonly number[] = [1];

/** SDK features an admin can turn on per game (game-player.md section 9). */
export const SDK_CAPABILITIES = [
  'LIFECYCLE',
  'ADS_INTERSTITIAL',
  'ADS_REWARDED',
  'PROGRESS',
] as const;
export type SdkCapability = (typeof SDK_CAPABILITIES)[number];

export const MESSAGE_DIRECTIONS = ['game-to-host', 'host-to-game'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

/** The largest message accepted, measured as UTF-8 JSON. Larger ones are dropped unread. */
export const MAX_MESSAGE_BYTES = 32 * 1024;
/** The largest saved progress value, measured as UTF-8 JSON. */
export const MAX_PROGRESS_BYTES = 16 * 1024;
/** The longest `fatal_error` text kept for the log. */
export const MAX_ERROR_MESSAGE_LENGTH = 500;
/** At most this many capabilities in `host_init`. */
const MAX_CAPABILITIES = 16;

/** Session and request ids: letters, digits, `_` and `-`, so they are safe to log. */
const IdSchema = z.string().check(z.regex(/^[A-Za-z0-9_-]{8,64}$/));
/** A version such as `1.0.0` or `1.2.0-beta.1`. */
const SdkVersionSchema = z
  .string()
  .check(z.regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}(-[0-9A-Za-z.-]{1,20})?$/));

const utf8 = new TextEncoder();

/** The size of a value as UTF-8 JSON; `null` when it is not JSON (a cycle, a `BigInt`, a function). */
export function jsonByteLength(value: unknown): number | null {
  try {
    const text = JSON.stringify(value);
    return text === undefined ? null : utf8.encode(text).length;
  } catch {
    return null;
  }
}

/**
 * A saved progress value: any JSON up to `MAX_PROGRESS_BYTES`. Zod runs the size check only on a value that
 * is already JSON, so `JSON.stringify` always gives text here.
 */
const ProgressDataSchema = z.json().check(
  z.refine((value) => utf8.encode(JSON.stringify(value)).length <= MAX_PROGRESS_BYTES, {
    message: `Saved progress is limited to ${MAX_PROGRESS_BYTES} bytes.`,
  }),
);

const EmptyPayloadSchema = z.object({});

/** The envelope fields every message has; `type` and `payload` are added per type. */
const ENVELOPE_SHAPE = {
  channel: z.literal(PROTOCOL_CHANNEL),
  version: z.number().check(z.int(), z.positive()),
  direction: z.enum(MESSAGE_DIRECTIONS),
  sessionId: z.optional(IdSchema),
  requestId: z.optional(IdSchema),
};

/** The envelope alone, `payload` any object: the first check of every message. */
export const EnvelopeSchema = z.object({
  ...ENVELOPE_SHAPE,
  type: z.string().check(z.regex(/^[a-z][a-z0-9_]{0,63}$/)),
  payload: z.record(z.string(), z.unknown()),
});

/** One message type: its direction, its payload schema and the schema of the whole message. */
function define<Type extends string, Payload extends z.ZodMiniType>(
  type: Type,
  direction: MessageDirection,
  payload: Payload,
) {
  return {
    direction,
    payload,
    schema: z.object({ ...ENVELOPE_SHAPE, type: z.literal(type), payload }),
  };
}

const HostReasonSchema = z.enum(['ad', 'visibility', 'user']);

/** Every message type of protocol version 1 (game-player.md section 10, "Message types"). */
export const MESSAGE_DEFINITIONS = {
  sdk_hello: define('sdk_hello', 'game-to-host', z.object({ sdkVersion: SdkVersionSchema })),
  host_init: define(
    'host_init',
    'host-to-game',
    z.object({
      // Plain strings: an older SDK skips capabilities it does not know (`knownCapabilities`).
      capabilities: z.array(z.string().check(z.maxLength(64))).check(z.maxLength(MAX_CAPABILITIES)),
      protocolVersion: z.number().check(z.int(), z.positive()),
    }),
  ),
  loading_progress: define(
    'loading_progress',
    'game-to-host',
    z.object({ percent: z.number().check(z.gte(0), z.lte(100)) }),
  ),
  game_ready: define('game_ready', 'game-to-host', EmptyPayloadSchema),
  game_started: define('game_started', 'game-to-host', EmptyPayloadSchema),
  game_paused: define('game_paused', 'game-to-host', EmptyPayloadSchema),
  game_resumed: define('game_resumed', 'game-to-host', EmptyPayloadSchema),
  game_over: define(
    'game_over',
    'game-to-host',
    // Zod 4 numbers are finite: `Infinity` and `NaN` (which `postMessage` can carry) fail.
    z.object({ score: z.optional(z.number()) }),
  ),
  ad_request: define(
    'ad_request',
    'game-to-host',
    z.object({ adType: z.enum(['interstitial', 'rewarded']) }),
  ),
  ad_result: define(
    'ad_result',
    'host-to-game',
    z.object({ status: z.enum(['shown', 'skipped', 'unavailable']), rewarded: z.boolean() }),
  ),
  progress_save: define('progress_save', 'game-to-host', z.object({ data: ProgressDataSchema })),
  progress_saved: define('progress_saved', 'host-to-game', z.object({ ok: z.boolean() })),
  progress_load: define('progress_load', 'game-to-host', EmptyPayloadSchema),
  progress_loaded: define(
    'progress_loaded',
    'host-to-game',
    z.object({ data: z.nullable(ProgressDataSchema) }),
  ),
  host_pause: define('host_pause', 'host-to-game', z.object({ reason: HostReasonSchema })),
  host_resume: define('host_resume', 'host-to-game', z.object({ reason: HostReasonSchema })),
  host_mute: define('host_mute', 'host-to-game', z.object({ muted: z.boolean() })),
  fatal_error: define(
    'fatal_error',
    'game-to-host',
    z.object({ message: z.string().check(z.maxLength(MAX_ERROR_MESSAGE_LENGTH)) }),
  ),
};

type Definitions = typeof MESSAGE_DEFINITIONS;
export type MessageType = keyof Definitions;
/** What a sender passes as the payload of this type. */
export type MessagePayload<Type extends MessageType> = z.input<Definitions[Type]['payload']>;
/** One checked message of this type. */
export type MessageOf<Type extends MessageType> = z.infer<Definitions[Type]['schema']>;
/** One checked message of any type, its payload typed by `type`. */
export type ZappyoMessage = MessageOf<MessageType>;

export const MESSAGE_TYPES: readonly string[] = Object.keys(MESSAGE_DEFINITIONS);

function isMessageType(type: string): type is MessageType {
  return Object.hasOwn(MESSAGE_DEFINITIONS, type);
}

/** Each request and the answer that repeats its `requestId`. */
export const REQUEST_ANSWERS = {
  ad_request: 'ad_result',
  progress_save: 'progress_saved',
  progress_load: 'progress_loaded',
} as const satisfies Partial<Record<MessageType, MessageType>>;

const ANSWER_TYPES: ReadonlySet<string> = new Set(Object.values(REQUEST_ANSWERS));

/** Does this type carry a `requestId` (a request, or the answer to one)? */
export function needsRequestId(type: MessageType): boolean {
  return Object.hasOwn(REQUEST_ANSWERS, type) || ANSWER_TYPES.has(type);
}

/** The one type sent before the game has a session id. */
const HANDSHAKE_TYPE: MessageType = 'sdk_hello';

/** Why `parseMessage` dropped a message. Dropped messages are only ever logged at debug level. */
export type DropReason =
  | 'not-zappyo'
  | 'too-large'
  | 'bad-envelope'
  | 'unsupported-version'
  | 'unknown-type'
  | 'wrong-direction'
  | 'missing-session-id'
  | 'missing-request-id'
  | 'bad-payload';

export type ParseResult = { ok: true; message: ZappyoMessage } | { ok: false; reason: DropReason };

function drop(reason: DropReason): ParseResult {
  return { ok: false, reason };
}

/**
 * Checks a value received through `postMessage` as a message sent in `direction`. Never throws. The value
 * is measured before it is parsed, so an oversized message costs one `JSON.stringify` and nothing more.
 */
export function parseMessage(data: unknown, direction: MessageDirection): ParseResult {
  if (
    typeof data !== 'object' ||
    data === null ||
    Reflect.get(data, 'channel') !== PROTOCOL_CHANNEL
  ) {
    return drop('not-zappyo');
  }
  if ((jsonByteLength(data) ?? Infinity) > MAX_MESSAGE_BYTES) {
    return drop('too-large');
  }
  const envelope = EnvelopeSchema.safeParse(data);
  if (!envelope.success) {
    return drop('bad-envelope');
  }
  const { type, version, sessionId, requestId } = envelope.data;
  if (!SUPPORTED_PROTOCOL_VERSIONS.includes(version)) {
    return drop('unsupported-version');
  }
  if (!isMessageType(type)) {
    return drop('unknown-type');
  }
  const definition = MESSAGE_DEFINITIONS[type];
  if (envelope.data.direction !== direction || definition.direction !== direction) {
    return drop('wrong-direction');
  }
  if (type !== HANDSHAKE_TYPE && sessionId === undefined) {
    return drop('missing-session-id');
  }
  if (needsRequestId(type) && requestId === undefined) {
    return drop('missing-request-id');
  }
  // The envelope passed above, so only the payload can fail here.
  const message = definition.schema.safeParse(data);
  return message.success ? { ok: true, message: message.data } : drop('bad-payload');
}

/**
 * Builds a message of this type, filling in the channel, the version and the type's direction, and checks
 * it with the type's schema, so neither side ever sends a message the other would drop. Throws when the
 * payload or an id is not valid (for example progress larger than `MAX_PROGRESS_BYTES`).
 */
export function createMessage<Type extends MessageType>(
  type: Type,
  payload: MessagePayload<Type>,
  ids: { sessionId?: string; requestId?: string } = {},
): ZappyoMessage {
  const definition: Definitions[Type] = MESSAGE_DEFINITIONS[type];
  return definition.schema.parse({
    channel: PROTOCOL_CHANNEL,
    version: PROTOCOL_VERSION,
    direction: definition.direction,
    type,
    ...ids,
    payload,
  });
}

/**
 * The capability a game needs for this message to be acted on, or `null` when every game may send it.
 * Lifecycle messages are always accepted; they are only recorded for analytics with `LIFECYCLE`
 * (`recordedOnlyWith`).
 */
export function requiredCapability(message: ZappyoMessage): SdkCapability | null {
  switch (message.type) {
    case 'ad_request':
      return message.payload.adType === 'rewarded' ? 'ADS_REWARDED' : 'ADS_INTERSTITIAL';
    case 'progress_save':
    case 'progress_load':
      return 'PROGRESS';
    default:
      return null;
  }
}

/** Types that are always accepted but recorded for analytics only when the game has `LIFECYCLE`. */
export const LIFECYCLE_TYPES = [
  'game_ready',
  'game_started',
  'game_paused',
  'game_resumed',
  'game_over',
] as const satisfies readonly MessageType[];

/** The capabilities from `host_init` this SDK knows; newer ones are skipped. */
export function knownCapabilities(capabilities: readonly string[]): SdkCapability[] {
  return SDK_CAPABILITIES.filter((capability) => capabilities.includes(capability));
}
