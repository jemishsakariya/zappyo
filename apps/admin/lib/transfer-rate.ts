import { formatFileSize } from './format';

/*
 * The speed and time left of an upload, from what it reported over the last few seconds. A rate over a
 * short window follows a connection that slows down or recovers; the whole upload's average would not.
 */

/** How far back the speed looks. */
export const RATE_WINDOW_MS = 5_000;

export type TransferSample = { at: number; sentBytes: number };

/** The samples worth keeping: those inside the window before the latest one. */
export function recentSamples(
  samples: readonly TransferSample[],
  windowMs = RATE_WINDOW_MS,
): TransferSample[] {
  const latest = samples.at(-1);
  return latest === undefined ? [] : samples.filter((sample) => latest.at - sample.at <= windowMs);
}

/** Bytes a second over the samples, or `null` until there is a second's worth to measure. */
export function bytesPerSecond(samples: readonly TransferSample[]): number | null {
  const first = samples[0];
  const latest = samples.at(-1);
  if (first === undefined || latest === undefined || latest.at - first.at < 1_000) {
    return null;
  }
  const sent = latest.sentBytes - first.sentBytes;
  return sent <= 0 ? null : (sent * 1_000) / (latest.at - first.at);
}

/** `2.1 MB/s`. */
export function speedText(rate: number): string {
  return `${formatFileSize(Math.round(rate))}/s`;
}

/** `about 40 seconds left`, `about 3 minutes left`, `about 2 hours left`. */
export function timeLeftText(remainingBytes: number, rate: number): string {
  const seconds = Math.max(1, Math.ceil(remainingBytes / rate));
  if (seconds < 60) {
    return seconds === 1 ? 'about 1 second left' : `about ${String(seconds)} seconds left`;
  }
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return minutes === 1 ? 'about 1 minute left' : `about ${String(minutes)} minutes left`;
  }
  const hours = Math.round(minutes / 60);
  return hours === 1 ? 'about 1 hour left' : `about ${String(hours)} hours left`;
}
