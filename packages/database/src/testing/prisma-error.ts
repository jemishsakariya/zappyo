import { Prisma } from '../generated/prisma/client.js';

/**
 * A real Prisma "known request" error with the given code, for testing error handling without a database.
 * `meta` is what Prisma attaches, such as the driver adapter's cause.
 */
export function createKnownPrismaError(
  code: string,
  message = `Prisma error ${code}`,
  meta?: Record<string, unknown>,
): Error {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: Prisma.prismaVersion.client,
    ...(meta === undefined ? {} : { meta }),
  });
}
