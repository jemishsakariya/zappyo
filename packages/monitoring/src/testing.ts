/**
 * Tests only: a Sentry transport that keeps every event in memory instead of sending it, so a test can
 * check what would have left the server.
 */
import {
  createTransport,
  parseEnvelope,
  type BaseTransportOptions,
  type ErrorEvent,
  type Transport,
} from '@sentry/core';

export interface RecordingTransport {
  /** Pass as the monitor's `transport`. */
  readonly transport: (options: BaseTransportOptions) => Transport;
  /** Every event sent so far, as Sentry would receive it (after the scrubber). */
  readonly events: ErrorEvent[];
  /** Every envelope's raw text, to check nothing secret appears anywhere in it. */
  readonly rawEnvelopes: string[];
}

function textOf(body: string | Uint8Array): string {
  return typeof body === 'string' ? body : new TextDecoder().decode(body);
}

function isErrorEvent(value: unknown): value is ErrorEvent {
  return typeof value === 'object' && value !== null && 'event_id' in value;
}

export function createRecordingTransport(): RecordingTransport {
  const events: ErrorEvent[] = [];
  const rawEnvelopes: string[] = [];
  return {
    events,
    rawEnvelopes,
    transport: (options) =>
      createTransport(options, (request) => {
        rawEnvelopes.push(textOf(request.body));
        const [, items] = parseEnvelope(request.body);
        for (const [header, payload] of items) {
          if (header.type === 'event' && isErrorEvent(payload)) {
            events.push(payload);
          }
        }
        return Promise.resolve({ statusCode: 200 });
      }),
  };
}
