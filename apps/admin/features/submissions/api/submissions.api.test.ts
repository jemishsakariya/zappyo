import type { z } from 'zod';
import {
  AdminSubmissionListItemSchema,
  AdminSubmissionSchema,
  ConvertedSubmissionSchema,
  EmailPreviewSchema,
  PreviewTokenSchema,
  SubmissionFileDownloadSchema,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  addSubmissionNote,
  convertSubmission,
  createSubmissionPreviewToken,
  decideSubmission,
  getSubmission,
  getSubmissionFileDownload,
  listSubmissions,
  previewDecisionEmail,
  submissionImageUrl,
} from './submissions.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options?: unknown) => Promise<unknown>>(),
  list: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: z.ZodType, options: unknown) => Promise<unknown>
  >(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client, ADMIN_API_BASE: '/api/v1/admin' }));

const ID = 'sub/1';
const BASE = '/submissions/sub%2F1';

beforeEach(() => {
  for (const mock of Object.values(client)) {
    mock.mockReset().mockResolvedValue(undefined);
  }
});

describe('the submission calls', () => {
  it('read the queue and one submission, checked', async () => {
    await listSubmissions({ page: 1, pageSize: 24, sort: 'createdAt', status: 'PENDING_REVIEW' });
    expect(client.list).toHaveBeenCalledWith('/submissions', AdminSubmissionListItemSchema, {
      query: { page: 1, pageSize: 24, sort: 'createdAt', status: 'PENDING_REVIEW' },
    });
    await getSubmission(ID);
    expect(client.get).toHaveBeenCalledWith(BASE, AdminSubmissionSchema, {});
  });

  it('point images at the API’s checked copy on the panel’s own origin', () => {
    expect(submissionImageUrl(ID, 'file?2')).toBe(
      '/api/v1/admin/submissions/sub%2F1/files/file%3F2/image',
    );
  });

  it('ask for a download link, a note, an email preview and a preview address', async () => {
    await getSubmissionFileDownload(ID, 'file-1');
    expect(client.get).toHaveBeenCalledWith(
      `${BASE}/files/file-1/download`,
      SubmissionFileDownloadSchema,
    );
    await addSubmissionNote(ID, 'Looks fine.');
    expect(client.send).toHaveBeenLastCalledWith('POST', `${BASE}/notes`, AdminSubmissionSchema, {
      body: { message: 'Looks fine.' },
    });
    await previewDecisionEmail(ID, { decision: 'REJECT', reason: 'No.' });
    expect(client.send).toHaveBeenLastCalledWith(
      'POST',
      `${BASE}/email-preview`,
      EmailPreviewSchema,
      { body: { decision: 'REJECT', reason: 'No.' } },
    );
    await createSubmissionPreviewToken(ID);
    expect(client.send).toHaveBeenLastCalledWith(
      'POST',
      `${BASE}/preview-token`,
      PreviewTokenSchema,
      {},
    );
  });

  it('send each decision to its route, and convert', async () => {
    await decideSubmission(ID, { decision: 'REQUEST_CHANGES', message: 'Add sound.' });
    expect(client.send).toHaveBeenLastCalledWith(
      'POST',
      `${BASE}/request-changes`,
      AdminSubmissionSchema,
      { body: { message: 'Add sound.' } },
    );
    await decideSubmission(ID, { decision: 'APPROVE', message: '' });
    expect(client.send).toHaveBeenLastCalledWith('POST', `${BASE}/approve`, AdminSubmissionSchema, {
      body: { message: '' },
    });
    await decideSubmission(ID, { decision: 'REJECT', reason: 'Not yours.' });
    expect(client.send).toHaveBeenLastCalledWith('POST', `${BASE}/reject`, AdminSubmissionSchema, {
      body: { reason: 'Not yours.' },
    });
    await convertSubmission(ID);
    expect(client.send).toHaveBeenLastCalledWith(
      'POST',
      `${BASE}/convert`,
      ConvertedSubmissionSchema,
      {},
    );
  });
});
