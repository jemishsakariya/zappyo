import { z } from 'zod';

/**
 * The `updatedAt` the form loaded. When the record changed since, the API answers `409 STALE_UPDATE`
 * (kyp/api-design.md section 11).
 */
export const LoadedUpdatedAtSchema = z.iso.datetime();

/** For `.refine()` on an edit body: true when a field other than `updatedAt` is present. */
export function atLeastOneChange(body: Record<string, unknown>): boolean {
  return Object.entries(body).some(([key, value]) => key !== 'updatedAt' && value !== undefined);
}
