/** Turns upload session rows into the admin contract (`UploadSession`). */
import type { UploadSession } from '@zappyo/validation';

import type { UploadSessionRow } from './uploads.repository.js';
import { effectiveStatus, partPlanFor } from './uploads.rules.js';

export function toUploadSession(row: UploadSessionRow, now: Date): UploadSession {
  const size = Number(row.declaredSizeBytes);
  const plan = row.kind === 'FOLDER' ? null : partPlanFor(size);
  return {
    id: row.id,
    purpose: row.purpose,
    kind: row.kind,
    status: effectiveStatus(row, now),
    gameId: row.gameId,
    fileName: row.fileName,
    declaredSizeBytes: size,
    partSizeBytes: plan?.partSizeBytes ?? null,
    partCount: plan?.partCount ?? null,
    expiresAt: row.expiresAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
