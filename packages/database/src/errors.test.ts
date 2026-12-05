import { describe, expect, it } from 'vitest';

import { isRecordNotFoundError, isUniqueConstraintError } from './errors.js';
import { createKnownPrismaError } from './testing/index.js';

describe('Prisma error checks', () => {
  it('recognise a unique-constraint failure', () => {
    expect(isUniqueConstraintError(createKnownPrismaError('P2002'))).toBe(true);
    expect(isRecordNotFoundError(createKnownPrismaError('P2002'))).toBe(false);
  });

  it('recognise a missing record', () => {
    expect(isRecordNotFoundError(createKnownPrismaError('P2025'))).toBe(true);
  });

  it('ignore other errors', () => {
    expect(isUniqueConstraintError(new Error('P2002'))).toBe(false);
    expect(isUniqueConstraintError(createKnownPrismaError('P2003'))).toBe(false);
  });
});
