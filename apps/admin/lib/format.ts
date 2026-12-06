/*
 * Admin-only formatting. Sizes count in 1024s, like the upload limits in settings (`50 MB` is 50 × 1024²
 * bytes), so a limit and the size of a refused file read the same way.
 */

const UNITS = ['KB', 'MB', 'GB', 'TB'] as const;
const STEP = 1024;

function roundOff(value: number): number {
  return Math.round(value * 10) / 10;
}

/** A size for people: `512 bytes`, `1.5 MB`, `50 MB`. One decimal at most, none when it is zero. */
export function formatFileSize(bytes: number): string {
  if (bytes < STEP) {
    return bytes === 1 ? '1 byte' : `${String(bytes)} bytes`;
  }
  let value = bytes / STEP;
  let unit = 0;
  // Compare the rounded value, so 1023.99 KB reads `1 MB`, not `1,024 KB`.
  while (roundOff(value) >= STEP && unit < UNITS.length - 1) {
    value /= STEP;
    unit += 1;
  }
  return `${roundOff(value).toLocaleString('en', { maximumFractionDigits: 1 })} ${UNITS[unit] ?? ''}`;
}
