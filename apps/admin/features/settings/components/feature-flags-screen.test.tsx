import { screen, waitFor, within } from '@testing-library/react';
import type { AuditLogListItem, ListAuditLogsQuery, SaveSettingsBody } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { pageOf, renderInPanel } from '@/test/admin-users-samples';
import { listItemOf, sampleAuditEntry } from '@/test/audit-log-samples';
import { attributeOf, textOf } from '@/test/dom-text';

import type { FeaturesSettingsGroup } from '../lib/feature-flags';

import { FeatureFlagsScreen } from './feature-flags-screen';

const api = vi.hoisted(() => ({
  getFeaturesSettings: vi.fn<() => Promise<FeaturesSettingsGroup>>(),
  saveFeaturesSettings: vi.fn<(body: SaveSettingsBody) => Promise<FeaturesSettingsGroup>>(),
  getGeneralSettings: vi.fn(),
  saveGeneralSettings: vi.fn(),
  getBrandingSettings: vi.fn(),
  saveBrandingSettings: vi.fn(),
  getMaintenanceSettings: vi.fn(),
  saveMaintenanceSettings: vi.fn(),
  getUploadsSettings: vi.fn(),
  saveUploadsSettings: vi.fn(),
  getAnalyticsSettings: vi.fn(),
  saveAnalyticsSettings: vi.fn(),
  getGamesSettings: vi.fn(),
  saveGamesSettings: vi.fn(),
  getRegistrationSettings: vi.fn(),
  saveRegistrationSettings: vi.fn(),
  getPlayerSettings: vi.fn(),
  savePlayerSettings: vi.fn(),
  getSubmissionsSettings: vi.fn(),
  saveSubmissionsSettings: vi.fn(),
  getEmailSettings: vi.fn(),
  saveEmailSettings: vi.fn(),
  sendTestEmail: vi.fn(),
  getContactSettings: vi.fn(),
  saveContactSettings: vi.fn(),
  getDeveloperTermsPage: vi.fn(),
}));
vi.mock('../api/settings.api', () => api);

const audit = vi.hoisted(() => ({
  listAuditLogs: vi.fn<(params: ListAuditLogsQuery) => Promise<ListResult<AuditLogListItem>>>(),
  getAuditLog: vi.fn(),
}));
vi.mock('@/features/audit-logs/api/audit-logs.api', () => audit);

const SAVED_AT = '2026-12-17T09:00:00.000Z';
const ALL_ON: FeaturesSettingsGroup = {
  values: { ratings: true, favorites: true, gameReports: true },
  updatedAt: SAVED_AT,
};

function renderScreen(
  permissions: Parameters<typeof renderInPanel>[1] = { permissions: ['settings.manage'] },
): ReturnType<typeof renderInPanel> {
  return renderInPanel(<FeatureFlagsScreen />, permissions);
}

async function flagItem(name: string): Promise<HTMLElement> {
  const heading = await screen.findByRole('heading', { name });
  const item = heading.closest('li');
  if (item === null) {
    throw new Error(`No flag ${name}.`);
  }
  return item;
}

beforeEach(() => {
  api.getFeaturesSettings.mockReset().mockResolvedValue(ALL_ON);
  api.saveFeaturesSettings
    .mockReset()
    .mockImplementation((body) =>
      Promise.resolve({ values: body.values, updatedAt: '2026-12-17T10:00:00.000Z' }),
    );
  audit.listAuditLogs.mockReset().mockResolvedValue(
    pageOf([
      listItemOf(
        sampleAuditEntry({
          action: 'settings.updated',
          entityType: 'settings',
          entityId: 'features',
          summary: 'Updated the feature flags',
        }),
      ),
    ]),
  );
});

describe('the feature flags screen', () => {
  it('shows a loading state, then each flag with what it controls and its state', async () => {
    renderScreen();
    expect(screen.getByText('Loading the feature flags')).toBeDefined();
    const ratings = await flagItem('Ratings');
    expect(textOf(ratings)).toContain('Players can rate games');
    const toggle = within(ratings).getByRole('switch', { name: 'Ratings' });
    expect(attributeOf(toggle, 'aria-checked')).toBe('true');
    expect(textOf(await flagItem('Favourites'))).toContain('favourites page');
    expect(textOf(await flagItem('Game reports'))).toContain('Report button');
    expect(textOf(screen.getByText(/Last changed/))).not.toContain(' by ');
    expect(audit.listAuditLogs).not.toHaveBeenCalled();
  });

  it('shows the error state with the request id', async () => {
    api.getFeaturesSettings.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-f' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load the feature flags')).toBeDefined();
    expect(screen.getByText(/req-f/)).toBeDefined();
  });

  it('asks before switching a flag, and changes nothing when cancelled', async () => {
    const user = renderScreen();
    const ratings = await flagItem('Ratings');
    await user.click(within(ratings).getByRole('switch', { name: 'Ratings' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Turn Ratings off?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(api.saveFeaturesSettings).not.toHaveBeenCalled();
    expect(attributeOf(within(ratings).getByRole('switch'), 'aria-checked')).toBe('true');
  });

  it('saves every flag with the switched one, from the version it loaded', async () => {
    const user = renderScreen();
    const reports = await flagItem('Game reports');
    await user.click(within(reports).getByRole('switch', { name: 'Game reports' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Turn Game reports off?' });
    await user.click(within(dialog).getByRole('button', { name: 'Turn Game reports off' }));
    await waitFor(() => {
      expect(api.saveFeaturesSettings).toHaveBeenCalledWith({
        values: { ratings: true, favorites: true, gameReports: false },
        updatedAt: SAVED_AT,
      });
    });
    await waitFor(() => {
      expect(
        attributeOf(within(reports).getByRole('switch', { name: 'Game reports' }), 'aria-checked'),
      ).toBe('false');
    });
  });

  it('says when someone else changed the flags and shows their version', async () => {
    api.saveFeaturesSettings.mockRejectedValueOnce(
      new ApiError({ status: 409, code: 'STALE_UPDATE', message: 'Stale.', requestId: 'req-s' }),
    );
    const user = renderScreen();
    const favourites = await flagItem('Favourites');
    api.getFeaturesSettings.mockResolvedValue({
      values: { ratings: true, favorites: false, gameReports: true },
      updatedAt: '2026-12-17T09:30:00.000Z',
    });
    await user.click(within(favourites).getByRole('switch', { name: 'Favourites' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Turn Favourites off?' });
    await user.click(within(dialog).getByRole('button', { name: 'Turn Favourites off' }));
    expect(await within(dialog).findByText(/Someone else changed the flags/)).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(
        attributeOf(within(favourites).getByRole('switch', { name: 'Favourites' }), 'aria-checked'),
      ).toBe('false');
    });
  });

  it('shows a flag it does not know, read only, without breaking the screen', async () => {
    api.getFeaturesSettings.mockResolvedValue({
      values: { ...ALL_ON.values, leaderboards: true, oddValue: 'maybe' },
      updatedAt: SAVED_AT,
    });
    renderScreen();
    const unknown = await flagItem('leaderboards');
    expect(textOf(unknown)).toContain('This panel does not know this flag yet.');
    expect(within(unknown).queryByRole('switch')).toBeNull();
    expect(textOf(await flagItem('oddValue'))).toContain('Unknown value');
  });

  it('names who changed the flags last for an admin who may read the audit log', async () => {
    renderScreen({ permissions: ['settings.manage', 'audit-logs.view'] });
    await waitFor(() => {
      expect(textOf(screen.getByText(/Last changed/))).toContain('by Ana Admin');
    });
    expect(audit.listAuditLogs).toHaveBeenCalledWith(
      {
        page: 1,
        pageSize: 1,
        action: 'settings.updated',
        entityType: 'settings',
        entityId: 'features',
      },
      expect.anything(),
    );
  });

  it('leaves the name out quietly when the audit log cannot be read', async () => {
    audit.listAuditLogs.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-a' }),
    );
    renderScreen({ permissions: ['settings.manage', 'audit-logs.view'] });
    await flagItem('Ratings');
    await waitFor(() => {
      expect(audit.listAuditLogs).toHaveBeenCalled();
    });
    expect(textOf(screen.getByText(/Last changed/))).not.toContain(' by ');
    expect(screen.queryByText(/req-a/)).toBeNull();
  });

  it('says when the flags were never changed', async () => {
    api.getFeaturesSettings.mockResolvedValue({ ...ALL_ON, updatedAt: null });
    renderScreen();
    expect(await screen.findByText(/Never changed/)).toBeDefined();
  });
});
