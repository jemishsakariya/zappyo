import { describe, expect, it } from 'vitest';

import {
  SUBMISSION_STATUS_FILTER,
  SubmissionsQueueSchema,
  submissionsListQuery,
} from './submissions-queue';

describe('submissions queue', () => {
  it('opens on the submissions that need review', () => {
    const query = SubmissionsQueueSchema.parse({});
    expect(query.status).toBe('PENDING_REVIEW');
    expect(submissionsListQuery(query).status).toBe('PENDING_REVIEW');
    expect(SUBMISSION_STATUS_FILTER.unsetLabel).toBe('Status: needs review');
  });

  it('sends no status for all statuses', () => {
    const query = SubmissionsQueueSchema.parse({ status: 'ALL' });
    expect(submissionsListQuery(query)).not.toHaveProperty('status');
    expect(submissionsListQuery(SubmissionsQueueSchema.parse({ status: 'APPROVED' })).status).toBe(
      'APPROVED',
    );
  });

  it('offers every other status and all of them in the filter', () => {
    const values = SUBMISSION_STATUS_FILTER.options.map((option) => option.value);
    expect(values).not.toContain('PENDING_REVIEW');
    expect(values).toContain('APPROVED');
    expect(values.at(-1)).toBe('ALL');
  });
});
