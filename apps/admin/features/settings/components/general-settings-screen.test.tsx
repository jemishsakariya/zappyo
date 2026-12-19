import { screen, waitFor, within } from '@testing-library/react';
import {
  GeneralSettingsSchema,
  SETTINGS_DEFAULTS,
  type SaveSettingsBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf } from '@/test/dom-text';

import type { GeneralSettingsGroup } from '../lib/general-settings';

import { GeneralSettingsScreen } from './general-settings-screen';

const api = vi.hoisted(() => ({
  getGeneralSettings: vi.fn<() => Promise<GeneralSettingsGroup>>(),
  saveGeneralSettings: vi.fn<(body: SaveSettingsBody) => Promise<GeneralSettingsGroup>>(),
}));
vi.mock('../api/settings.api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...api,
}));

const SAVED_AT = '2026-12-19T09:00:00.000Z';
const ACCENT_NAMES = ['Purple', 'Coral', 'Blue', 'Violet', 'Green'];

beforeEach(() => {
  toast.clear();
  api.getGeneralSettings.mockReset().mockResolvedValue({
    values: { ...SETTINGS_DEFAULTS.general, accent: 'blue' },
    updatedAt: SAVED_AT,
  });
  api.saveGeneralSettings
    .mockReset()
    .mockImplementation((body) =>
      Promise.resolve({ values: GeneralSettingsSchema.parse(body.values), updatedAt: SAVED_AT }),
    );
});

async function accentGroup(): Promise<HTMLElement> {
  const form = await screen.findByRole('form', { name: 'General settings' });
  return within(form).getByRole('group', { name: 'Accent colour' });
}

describe('the accent colour in the General settings (P8-AD-14)', () => {
  it('offers the five accents by name, each with a sample of its colour', async () => {
    renderInPanel(<GeneralSettingsScreen />, { permissions: ['settings.manage'] });
    const group = await accentGroup();
    expect(within(group).getAllByRole('radio')).toHaveLength(ACCENT_NAMES.length);
    for (const name of ACCENT_NAMES) {
      expect(within(group).getByRole('radio', { name })).toBeDefined();
    }
    // The sample is decoration: hidden from screen readers, coloured by the accent's own tokens.
    const samples = [...group.querySelectorAll('[data-accent]')];
    expect(samples.map((sample) => attributeOf(sample, 'data-accent'))).toEqual([
      'purple',
      'coral',
      'blue',
      'violet',
      'green',
    ]);
    for (const sample of samples) {
      expect(attributeOf(sample.parentElement, 'aria-hidden')).toBe('true');
    }
  });

  it('selects the saved accent', async () => {
    renderInPanel(<GeneralSettingsScreen />, { permissions: ['settings.manage'] });
    const group = await accentGroup();
    const checked = within(group)
      .getAllByRole('radio')
      .filter((choice) => choice instanceof HTMLInputElement && choice.checked);
    expect(checked.map((choice) => attributeOf(choice, 'value'))).toEqual(['blue']);
  });

  it('saves the chosen accent with the rest of the group', async () => {
    const user = renderInPanel(<GeneralSettingsScreen />, { permissions: ['settings.manage'] });
    const group = await accentGroup();
    await user.click(within(group).getByRole('radio', { name: 'Green' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.saveGeneralSettings).toHaveBeenCalledWith({
        values: { ...SETTINGS_DEFAULTS.general, accent: 'green' },
        updatedAt: SAVED_AT,
      });
    });
  });
});
