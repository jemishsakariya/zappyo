import { screen, waitFor, within } from '@testing-library/react';
import type { AuditLogEntry, AuditLogListItem, ListAuditLogsQuery } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { ADMIN_ID, GAME_ENTITY_ID, auditPage, sampleAuditEntry } from '@/test/audit-log-samples';
import { textOf } from '@/test/dom-text';
import { memoryRouter } from '@/test/memory-router';

import { AuditLogScreen } from './audit-log-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listAuditLogs: vi.fn<(params: ListAuditLogsQuery) => Promise<ListResult<AuditLogListItem>>>(),
  getAuditLog: vi.fn<(id: string) => Promise<AuditLogEntry>>(),
}));
vi.mock('../api/audit-logs.api', () => api);

const SECRET_ENTRY_ID = '0190b5a4-0000-7000-8000-00000000c002';
const SYSTEM_ENTRY_ID = '0190b5a4-0000-7000-8000-00000000c003';

let stored: AuditLogEntry[] = [];

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<AuditLogScreen />, { permissions: ['audit-logs.view'] });
}

async function rowOf(summary: string): Promise<HTMLElement> {
  const button = await screen.findByRole('button', { name: summary });
  const row = button.closest('tr');
  if (row === null) {
    throw new Error(`No row for ${summary}.`);
  }
  return row;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));
  memoryRouter.reset('/system/audit-log');
  stored = [
    sampleAuditEntry(),
    sampleAuditEntry({
      id: SECRET_ENTRY_ID,
      action: 'ads.provider_updated',
      entityType: 'ad_provider',
      entityId: 'ADSENSE',
      summary: 'Updated the AdSense provider',
      before: { isEnabled: false, apiKey: '[removed]' },
      after: { isEnabled: true, apiKey: '[removed]' },
      details: { changedSecrets: ['apiKey'] },
    }),
    sampleAuditEntry({
      id: SYSTEM_ENTRY_ID,
      admin: null,
      action: 'auth.login.failed',
      entityType: 'admin_user',
      entityId: null,
      summary: 'A sign-in failed',
      before: null,
      after: null,
      details: null,
      userAgent: null,
      requestId: null,
    }),
  ];
  api.listAuditLogs
    .mockReset()
    .mockImplementation((params) => Promise.resolve(auditPage(stored, params)));
  api.getAuditLog.mockReset().mockImplementation((id) => {
    const found = stored.find((entry) => entry.id === id);
    return found === undefined
      ? Promise.reject(
          new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Gone.', requestId: 'req-9' }),
        )
      : Promise.resolve(found);
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the audit log table', () => {
  it('shows a loading state, then who did what and when for the last 30 days', async () => {
    renderScreen();
    expect(screen.getByText('Loading the audit log')).toBeDefined();
    const published = await rowOf('Published Car Racing');
    expect(textOf(published)).toContain('Ana Admin');
    expect(textOf(published)).toContain('ana@example.test');
    expect(textOf(published)).toContain('Games: published');
    expect(textOf(published)).toContain('games.published');
    expect(textOf(published)).toContain('Game');
    expect(textOf(published)).toContain(GAME_ENTITY_ID);
    expect(textOf(await rowOf('A sign-in failed'))).toContain('System');
    expect(api.listAuditLogs).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, from: '2026-11-17', to: '2026-12-16' },
      expect.anything(),
    );
  });

  it('shows the error state with the request id', async () => {
    api.listAuditLogs.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-7' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load the audit log')).toBeDefined();
    expect(screen.getByText(/req-7/)).toBeDefined();
  });

  it('says when no entry is in the period', async () => {
    stored = [];
    renderScreen();
    expect(await screen.findByText('No entries for these dates')).toBeDefined();
  });

  it('narrows by action, entity, entity id and admin, all in the URL', async () => {
    const user = renderScreen();
    await rowOf('Published Car Racing');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Action' }), 'games.published');
    await waitFor(() => {
      expect(memoryRouter.current()).toBe('/system/audit-log?action=games.published');
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'A sign-in failed' })).toBeNull();
    });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Entity' }), 'game');

    await user.type(screen.getByRole('textbox', { name: /Entity id/ }), GAME_ENTITY_ID);
    await user.click(screen.getByRole('button', { name: 'Find' }));
    await user.click(await screen.findByRole('button', { name: 'Only actions by Ana Admin' }));

    await waitFor(() => {
      expect(api.listAuditLogs).toHaveBeenLastCalledWith(
        {
          page: 1,
          pageSize: 24,
          action: 'games.published',
          entityType: 'game',
          entityId: GAME_ENTITY_ID,
          adminUserId: ADMIN_ID,
          from: '2026-11-17',
          to: '2026-12-16',
        },
        expect.anything(),
      );
    });
    const url = new URL(memoryRouter.current(), 'http://panel.test');
    expect(url.searchParams.get('entityId')).toBe(GAME_ENTITY_ID);
    expect(url.searchParams.get('adminUserId')).toBe(ADMIN_ID);
    expect(await screen.findByText('Admin: Ana Admin')).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Remove the admin filter' }));
    await waitFor(() => {
      expect(
        new URL(memoryRouter.current(), 'http://panel.test').searchParams.has('adminUserId'),
      ).toBe(false);
    });
  });

  it('keeps the dates in the URL and sends them', async () => {
    memoryRouter.reset('/system/audit-log?from=2026-12-01&to=2026-12-10');
    renderScreen();
    await rowOf('Published Car Racing');
    expect(api.listAuditLogs).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, from: '2026-12-01', to: '2026-12-10' },
      expect.anything(),
    );
  });
});

describe('the audit entry drawer', () => {
  it('opens an entry with its facts, the before and after values and the details', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Published Car Racing' }));
    expect(memoryRouter.current()).toBe(
      '/system/audit-log?open=0190b5a4-0000-7000-8000-00000000c001',
    );
    const drawer = await screen.findByRole('dialog', { name: 'Published Car Racing' });
    const diff = await within(drawer).findByRole('table', { name: 'Before and after' });
    const status = within(diff)
      .getByRole('rowheader', { name: /Status/ })
      .closest('tr');
    expect(textOf(status)).toContain('Changed');
    expect(textOf(status)).toContain('DRAFT');
    expect(textOf(status)).toContain('PUBLISHED');
    const title = within(diff).getByRole('rowheader', { name: /Title/ }).closest('tr');
    expect(textOf(title)).not.toContain('Changed');
    expect(textOf(drawer)).toContain('req-audit-1');
    expect(textOf(drawer)).toContain('Mozilla/5.0 (test)');
    expect(textOf(drawer)).toContain('Ready for players');
    expect(textOf(drawer)).not.toMatch(/\bIP\b/);
    expect(within(drawer).queryByRole('button', { name: /Delete|Edit/ })).toBeNull();
  });

  it('shows a secret only as changed, never its stored placeholder', async () => {
    memoryRouter.reset(`/system/audit-log?open=${SECRET_ENTRY_ID}`);
    renderScreen();
    const drawer = await screen.findByRole('dialog', { name: 'Updated the AdSense provider' });
    const diff = await within(drawer).findByRole('table', { name: 'Before and after' });
    const secret = within(diff)
      .getByRole('rowheader', { name: /Api key/ })
      .closest('tr');
    expect(textOf(secret)).toContain('Changed. Secret values are never kept in the log.');
    expect(textOf(drawer)).not.toContain('[removed]');
  });

  it('shows an entry without values or an admin', async () => {
    memoryRouter.reset(`/system/audit-log?open=${SYSTEM_ENTRY_ID}`);
    renderScreen();
    const drawer = await screen.findByRole('dialog', { name: 'A sign-in failed' });
    expect(
      await within(drawer).findByText('This entry has no before or after values.'),
    ).toBeDefined();
    expect(textOf(drawer)).toContain('System');
    expect(textOf(drawer)).toContain('Not recorded');
  });

  it('shows the error state when the entry cannot be read', async () => {
    memoryRouter.reset('/system/audit-log?open=0190b5a4-0000-7000-8000-00000000ffff');
    renderScreen();
    expect(await screen.findByText('We could not load the entry')).toBeDefined();
    expect(screen.getAllByText(/req-9/).length).toBeGreaterThan(0);
  });
});
