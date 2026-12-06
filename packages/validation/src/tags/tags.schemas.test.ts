import { describe, expect, it } from 'vitest';

import { checkContract, type ContractCase } from '../../test/contract-checks.js';
import {
  CreateTagBodySchema,
  ListTagsQuerySchema,
  MergeTagBodySchema,
  UpdateTagBodySchema,
} from './tags.schemas.js';

const CASES: ContractCase[] = [
  { name: 'create', schema: CreateTagBodySchema, valid: { name: 'Cars' }, longField: 'name' },
  {
    name: 'update',
    schema: UpdateTagBodySchema,
    valid: { description: 'Driving games', updatedAt: '2026-12-06T10:00:00.000Z' },
    longField: 'description',
  },
  {
    name: 'merge',
    schema: MergeTagBodySchema,
    valid: { targetTagId: '0190f0f0-0000-7000-8000-00000000000a' },
  },
];

describe('tag contracts', () => {
  it.each(CASES)(
    '$name: accepts a valid body and refuses unknown keys and over-long text',
    (contract) => {
      checkContract(contract);
    },
  );

  it('lists by name unless another allowed sort is asked for', () => {
    expect(ListTagsQuerySchema.parse({}).sort).toBe('name');
    expect(ListTagsQuerySchema.parse({ sort: '-gamesCount' }).sort).toBe('-gamesCount');
    expect(ListTagsQuerySchema.safeParse({ sort: 'slug' }).success).toBe(false);
  });
});
