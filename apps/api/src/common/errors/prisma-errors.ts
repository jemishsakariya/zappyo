/**
 * Recognise the two Prisma errors the error handler maps, by their documented error codes, without
 * importing Prisma (only packages/database may import it).
 * P2002: a unique constraint failed. P2025: the record to change was not found.
 */
const KNOWN_REQUEST_ERROR = 'PrismaClientKnownRequestError';

function prismaErrorCode(error: unknown): string | null {
  if (error instanceof Error && error.name === KNOWN_REQUEST_ERROR && 'code' in error) {
    return typeof error.code === 'string' ? error.code : null;
  }
  return null;
}

export function isUniqueConstraintError(error: unknown): boolean {
  return prismaErrorCode(error) === 'P2002';
}

export function isRecordNotFoundError(error: unknown): boolean {
  return prismaErrorCode(error) === 'P2025';
}
