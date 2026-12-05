/**
 * Recognise the Prisma errors other code reacts to, so apps never import Prisma to check them.
 * P2002: a unique constraint failed. P2025: the record to change was not found.
 */
import { Prisma } from './generated/prisma/client.js';

export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export function isRecordNotFoundError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
}
