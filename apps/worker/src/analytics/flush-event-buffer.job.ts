/**
 * `flush-event-buffer` (P7-BE-04, kyp/backend/analytics.md section 3): moves the events the API buffered in
 * Redis into `analytics.analytics_events` in bulk. Every minute, on the `analytics` queue.
 *
 * - A run takes bounded batches (`FLUSH_BATCH_SIZE`, at most `FLUSH_MAX_BATCHES` of them); what is left
 *   waits for the next run.
 * - A batch that cannot be stored is put back at the head of the list, so no event is lost, and the job
 *   fails to be retried.
 * - Storing is idempotent: each event has the id the API gave it, and a second insert of the same event
 *   (a batch stored, then put back after a later failure) adds nothing.
 * - A record that is not a valid event is dropped and counted in the log; it can never become valid.
 */
import { sql, type DatabaseClient } from '@zappyo/database';
import {
  BufferedAnalyticsEventSchema,
  FLUSH_EVENT_BUFFER,
  type BufferedAnalyticsEvent,
} from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';
import { createEventPartitions, utcDateOf } from './event-partitions.js';

export const FLUSH_BATCH_SIZE = 2_000;
export const FLUSH_MAX_BATCHES = 25;

/** Parses one buffered record; `null` for anything that is not a valid event. */
function parseRecord(record: string): BufferedAnalyticsEvent | null {
  try {
    const parsed = BufferedAnalyticsEventSchema.safeParse(JSON.parse(record));
    return parsed.success ? parsed.data : null;
  } catch {
    // Not JSON at all: dropped like any other invalid record.
    return null;
  }
}

/**
 * Stores the events in one statement, creating any missing day partition first. Returns how many rows were
 * new (an event already stored is skipped).
 */
export async function storeEvents(
  database: DatabaseClient,
  events: readonly BufferedAnalyticsEvent[],
): Promise<number> {
  if (events.length === 0) {
    return 0;
  }
  const days = new Set(events.map((event) => utcDateOf(new Date(event.occurredAt))));
  for (const day of days) {
    await createEventPartitions(database, day, 1);
  }
  return database.$executeRaw(sql`
    INSERT INTO analytics.analytics_events (id, occurred_at, received_at, event_name, visitor_hash,
      game_id, category_id, device, country, traffic_source, is_suspected_bot, properties)
    SELECT e.id, e."occurredAt", e."receivedAt", e.name, e."visitorHash", e."gameId", e."categoryId",
      e.device, e.country, e."trafficSource", e."isSuspectedBot", e.properties
    FROM jsonb_to_recordset(${JSON.stringify(events)}::jsonb) AS e(
      id uuid, "occurredAt" timestamptz, "receivedAt" timestamptz, name text, "visitorHash" text,
      "gameId" uuid, "categoryId" uuid, device text, country text, "trafficSource" text,
      "isSuspectedBot" boolean, properties jsonb)
    ON CONFLICT (occurred_at, id) DO NOTHING`);
}

export const flushEventBufferJob = defineJob(
  FLUSH_EVENT_BUFFER,
  async (_payload, { database, analyticsBuffer, logger, signal }) => {
    if (analyticsBuffer === undefined) {
      throw new Error('flush-event-buffer needs the analytics buffer (REDIS_URL).');
    }
    let stored = 0;
    let invalid = 0;
    for (let batch = 0; batch < FLUSH_MAX_BATCHES && !signal.aborted; batch += 1) {
      const records = await analyticsBuffer.take(FLUSH_BATCH_SIZE);
      if (records.length === 0) {
        break;
      }
      const kept: string[] = [];
      const events: BufferedAnalyticsEvent[] = [];
      for (const record of records) {
        const event = parseRecord(record);
        if (event === null) {
          invalid += 1;
        } else {
          kept.push(record);
          events.push(event);
        }
      }
      try {
        stored += await storeEvents(database, events);
      } catch (error) {
        await analyticsBuffer.putBack(kept);
        logger.warn({ events: kept.length }, 'analytics batch put back: it could not be stored');
        throw error;
      }
      if (records.length < FLUSH_BATCH_SIZE) {
        break;
      }
    }
    if (invalid > 0) {
      logger.warn({ invalid }, 'invalid analytics records dropped');
    }
    logger.info({ stored }, 'analytics events stored');
  },
);
