import { describe, expect, it } from 'vitest';

import {
  isDatabaseUnavailableError,
  isRecordNotFoundError,
  isUniqueConstraintError,
} from './errors.js';
import { createKnownPrismaError } from './testing/index.js';

/** The `meta` Prisma attaches when the driver adapter failed, as seen from a real statement timeout. */
function driverFailure(cause: Record<string, unknown>): Record<string, unknown> {
  return { driverAdapterError: { name: 'DriverAdapterError', cause } };
}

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

describe('isDatabaseUnavailableError', () => {
  it.each(['P1001', 'P1002', 'P1008', 'P1017', 'P2024'])('recognises Prisma’s %s', (code) => {
    expect(isDatabaseUnavailableError(createKnownPrismaError(code))).toBe(true);
  });

  it.each(['57014', '57P01', '57P03', '53300', '08006'])(
    'recognises a driver failure with PostgreSQL code %s',
    (code) => {
      const error = createKnownPrismaError(
        'P2010',
        'Raw query failed.',
        driverFailure({ kind: 'postgres', originalCode: code }),
      );

      expect(isDatabaseUnavailableError(error)).toBe(true);
    },
  );

  it('recognises a server that cannot be reached', () => {
    const error = createKnownPrismaError(
      'P2010',
      'Raw query failed.',
      driverFailure({ kind: 'DatabaseNotReachable', host: '127.0.0.1', port: 1 }),
    );

    expect(isDatabaseUnavailableError(error)).toBe(true);
  });

  it('recognises the pool’s timeout', () => {
    expect(isDatabaseUnavailableError(new Error('timeout exceeded when trying to connect'))).toBe(
      true,
    );
  });

  it('leaves errors of the query itself alone', () => {
    const syntaxError = createKnownPrismaError(
      'P2010',
      'Raw query failed.',
      driverFailure({ kind: 'postgres', originalCode: '42601' }),
    );

    expect(isDatabaseUnavailableError(syntaxError)).toBe(false);
    expect(isDatabaseUnavailableError(createKnownPrismaError('P2002'))).toBe(false);
    expect(isDatabaseUnavailableError(new Error('something else'))).toBe(false);
    expect(isDatabaseUnavailableError('P1001')).toBe(false);
  });
});
