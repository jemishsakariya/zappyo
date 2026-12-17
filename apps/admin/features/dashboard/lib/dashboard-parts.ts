import type { AdminDashboard, DashboardPart, QueueName, StorageBucket } from '@zappyo/validation';

/**
 * How the dashboard shows one Phase 7 part (BE-0033): `hidden` for an admin without its permission (the
 * part is `null` and not listed as unavailable), `unavailable` when its source could not be read this time,
 * `ready` with its value otherwise.
 */
export type PartView<Value> =
  { state: 'hidden' } | { state: 'unavailable' } | { state: 'ready'; value: Value };

export function partView<Part extends DashboardPart>(
  dashboard: AdminDashboard,
  part: Part,
): PartView<NonNullable<AdminDashboard[Part]>> {
  if (dashboard.unavailable.includes(part)) {
    return { state: 'unavailable' };
  }
  const value = dashboard[part];
  return value === null ? { state: 'hidden' } : { state: 'ready', value };
}

/** Whether any of these parts has a card for this admin (ready or unavailable). */
export function showsAnyPart(dashboard: AdminDashboard, parts: readonly DashboardPart[]): boolean {
  return parts.some((part) => partView(dashboard, part).state !== 'hidden');
}

/** The queues in words, in the order the API lists them. */
export const QUEUE_LABELS: Readonly<Record<QueueName, string>> = {
  'game-processing': 'Game processing',
  'media-processing': 'Media processing',
  email: 'Email',
  analytics: 'Analytics',
  maintenance: 'Maintenance',
};

/** The storage buckets in words. */
export const BUCKET_LABELS: Readonly<Record<StorageBucket, string>> = {
  quarantine: 'Uploads being checked',
  games: 'Game files',
  media: 'Media library',
};

/**
 * The width of a bar, as a whole percentage of the largest value shown beside it. A value above zero gets
 * at least 2%, so it never looks like nothing; nothing to compare with gives 0.
 */
export function barPercent(value: number, largest: number): number {
  if (largest <= 0 || value <= 0) {
    return 0;
  }
  return Math.max(2, Math.round((value / largest) * 100));
}

/** "1 launch" or "12 launches"; "1 visitor" or "12 visitors". */
export function launchesText(count: number): string {
  return count === 1 ? '1 launch' : `${count.toLocaleString('en-GB')} launches`;
}
