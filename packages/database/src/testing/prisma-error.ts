import { Prisma } from '../generated/prisma/client.js';

/** A real Prisma "known request" error with the given code, for testing error handling without a database. */
export function createKnownPrismaError(code: string, message = `Prisma error ${code}`): Error {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: Prisma.prismaVersion.client,
  });
}
