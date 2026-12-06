/**
 * The checks every Phase 2 request contract gets (P2-BE-02): a valid example passes, an unknown key is
 * refused, an over-long string is refused and a value outside an enum is refused.
 */
import { expect } from 'vitest';
import type { z } from 'zod';

export interface ContractCase {
  name: string;
  schema: z.ZodType;
  valid: Record<string, unknown>;
  /** A string field whose limit is checked with a value far over it. */
  longField?: string;
  /** An enum field checked with a value outside the list. */
  enumField?: string;
}

/** A string much longer than any limit in the contracts. */
export const OVER_LONG = 'x'.repeat(100_001);

export function checkContract(contract: ContractCase): void {
  const { schema, valid } = contract;

  const accepted = schema.safeParse(valid);
  expect(accepted.error?.issues ?? []).toEqual([]);

  expect(schema.safeParse({ ...valid, unexpected: true }).success, 'unknown key').toBe(false);

  if (contract.longField !== undefined) {
    expect(
      schema.safeParse({ ...valid, [contract.longField]: OVER_LONG }).success,
      `over-long ${contract.longField}`,
    ).toBe(false);
  }
  if (contract.enumField !== undefined) {
    expect(
      schema.safeParse({ ...valid, [contract.enumField]: 'NOT_IN_THE_LIST' }).success,
      `bad ${contract.enumField}`,
    ).toBe(false);
  }
}
