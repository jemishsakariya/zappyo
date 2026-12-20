import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminAdsSettings,
  AdminAdsTxt,
  AdminConsentSettings,
  SaveAdsSettingsBody,
  SaveAdsTxtBody,
  SaveConsentSettingsBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { renderInPanel } from '@/test/admin-users-samples';
import {
  sampleAdsSettings,
  sampleAdsTxt,
  sampleConsentSettings,
  SUGGESTED_LINE,
} from '@/test/ads-samples';

import { AdRulesScreen } from './ad-rules-screen';
import { AdsTxtScreen } from './ads-txt-screen';
import { AdConsentScreen } from './consent-screen';

const api = vi.hoisted(() => ({
  getAdsSettings: vi.fn<() => Promise<AdminAdsSettings>>(),
  saveAdsSettings: vi.fn<(body: SaveAdsSettingsBody) => Promise<AdminAdsSettings>>(),
  getAdsTxt: vi.fn<() => Promise<AdminAdsTxt>>(),
  saveAdsTxt: vi.fn<(body: SaveAdsTxtBody) => Promise<AdminAdsTxt>>(),
  getConsentSettings: vi.fn<() => Promise<AdminConsentSettings>>(),
  saveConsentSettings: vi.fn<(body: SaveConsentSettingsBody) => Promise<AdminConsentSettings>>(),
}));
vi.mock('../api/ads.api', () => api);

const SAVED_AT = '2026-12-16T10:00:00.000Z';
const MANAGER = { permissions: ['ads.view', 'ads.manage'] } as const;

beforeEach(() => {
  toast.clear();
  api.getAdsSettings.mockReset().mockResolvedValue(sampleAdsSettings());
  api.saveAdsSettings
    .mockReset()
    .mockImplementation(({ updatedAt: _updatedAt, ...body }) =>
      Promise.resolve({ ...body, updatedAt: SAVED_AT }),
    );
  api.getAdsTxt.mockReset().mockResolvedValue(sampleAdsTxt());
  api.saveAdsTxt
    .mockReset()
    .mockImplementation((body) =>
      Promise.resolve(sampleAdsTxt({ content: body.content, updatedAt: SAVED_AT })),
    );
  api.getConsentSettings.mockReset().mockResolvedValue(sampleConsentSettings());
  api.saveConsentSettings
    .mockReset()
    .mockImplementation(({ updatedAt: _updatedAt, ...body }) =>
      Promise.resolve({ ...body, updatedAt: SAVED_AT }),
    );
});

describe('the ad rules', () => {
  const form = () => screen.getByRole('form', { name: 'Ad rules' });
  const gap = () => within(form()).getByRole('spinbutton', { name: /^Shortest gap/ });

  it('refuses a gap below the safe minimum, saying why', async () => {
    const user = renderInPanel(<AdRulesScreen />, MANAGER);
    await screen.findByRole('form', { name: 'Ad rules' });
    expect(screen.getByTestId('gap-in-words').textContent).toBe('That is 3 minutes.');
    await user.clear(gap());
    await user.type(gap(), '30');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await within(form()).findByText(
        'Leave at least 60 seconds between interstitials, so players are not shown one ad after another.',
      ),
    ).toBeDefined();
    expect(api.saveAdsSettings).not.toHaveBeenCalled();
  });

  it('saves test mode and the limits with the version it loaded', async () => {
    const user = renderInPanel(<AdRulesScreen />, MANAGER);
    await screen.findByRole('form', { name: 'Ad rules' });
    await user.click(within(form()).getByRole('switch', { name: 'Test mode' }));
    await user.clear(gap());
    await user.type(gap(), '240');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.saveAdsSettings).toHaveBeenCalledWith({
        testMode: true,
        interstitialMinSeconds: 240,
        interstitialMaxPerSession: 6,
        preGameAdsEnabled: false,
        midGameAdsEnabled: true,
        updatedAt: '2026-12-10T10:00:00.000Z',
      });
    });
  });
});

describe('the ads.txt editor', () => {
  const form = () => screen.getByRole('form', { name: 'ads.txt' });
  const box = () => within(form()).getByRole('textbox', { name: /^Contents of ads.txt/ });

  it('lists each malformed line with its number, and refuses the save', async () => {
    const user = renderInPanel(<AdsTxtScreen />, MANAGER);
    await screen.findByRole('form', { name: 'ads.txt' });
    expect(screen.queryByTestId('ads-txt-problems')).toBeNull();
    await user.type(box(), 'not a line{Enter}example.com, 1, MAYBE');
    const items = within(screen.getByTestId('ads-txt-problems')).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Line 3: Use: domain, account id, DIRECT or RESELLER, and an optional authority id.',
      'Line 4: The third field must be DIRECT or RESELLER.',
    ]);
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(await within(form()).findByText('Fix the 2 lines listed below first.')).toBeDefined();
    expect(api.saveAdsTxt).not.toHaveBeenCalled();
  });

  it('adds a suggested line, shows what is live and links to the public file', async () => {
    const user = renderInPanel(<AdsTxtScreen />, MANAGER);
    await screen.findByRole('form', { name: 'ads.txt' });
    expect(screen.getByTestId('ads-txt-live').textContent).toBe(
      '# Zappyo\nexample.com, 123, DIRECT\n',
    );
    expect(screen.getByRole('link', { name: /Open the public ads.txt/ }).getAttribute('href')).toBe(
      'https://site.example.test/ads.txt',
    );
    await user.click(screen.getByRole('button', { name: 'Add this line' }));
    expect(box()).toHaveProperty(
      'value',
      `# Zappyo\nexample.com, 123, DIRECT\n${SUGGESTED_LINE}\n`,
    );
    expect(screen.getByText('Already in the file')).toBeDefined();
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.saveAdsTxt).toHaveBeenCalledWith({
        content: `# Zappyo\nexample.com, 123, DIRECT\n${SUGGESTED_LINE}\n`,
        updatedAt: '2026-12-10T10:00:00.000Z',
      });
    });
  });

  it('asks before saving an empty file, and saves nothing when declined', async () => {
    const user = renderInPanel(<AdsTxtScreen />, MANAGER);
    await screen.findByRole('form', { name: 'ads.txt' });
    await user.clear(box());
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Save an empty ads.txt?' });
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(api.saveAdsTxt).not.toHaveBeenCalled();

    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    const again = await screen.findByRole('alertdialog', { name: 'Save an empty ads.txt?' });
    await user.click(within(again).getByRole('button', { name: 'Save an empty file' }));
    await waitFor(() => {
      expect(api.saveAdsTxt).toHaveBeenCalledWith({
        content: '',
        updatedAt: '2026-12-10T10:00:00.000Z',
      });
    });
    expect(await screen.findByText('The live file is empty.')).toBeDefined();
  });
});

describe('the consent settings', () => {
  const form = () => screen.getByRole('form', { name: 'Consent' });

  it('labels the test banner as development only and not certified', async () => {
    renderInPanel(<AdConsentScreen />, MANAGER);
    await screen.findByRole('form', { name: 'Consent' });
    const stub = within(form()).getByRole('radio', {
      name: 'Test banner (development only, not Google-certified)',
    });
    expect(stub.getAttribute('aria-describedby')).not.toBeNull();
    expect(within(form()).getByText(/never use it on the live site/)).toBeDefined();
    // No tool, no id box.
    expect(within(form()).queryByRole('textbox', { name: /^Consent tool id/ })).toBeNull();
  });

  it('checks the tool id pattern', async () => {
    const user = renderInPanel(<AdConsentScreen />, MANAGER);
    await screen.findByRole('form', { name: 'Consent' });
    await user.click(within(form()).getByRole('radio', { name: /^Test banner/ }));
    await user.type(within(form()).getByRole('textbox', { name: /^Consent tool id/ }), 'site id!');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await within(form()).findByText(
        'Use the id as the consent tool shows it: letters, digits, - and _ only.',
      ),
    ).toBeDefined();
    expect(api.saveConsentSettings).not.toHaveBeenCalled();
  });

  it('offers Cookiebot with its Domain Group ID, refuses a wrong id and sends a right one (P8-AD-17)', async () => {
    const id = '3f2a8c1e-5b7d-4e9f-a1c2-6d8e0b4f7a93';
    const user = renderInPanel(<AdConsentScreen />, MANAGER);
    await screen.findByRole('form', { name: 'Consent' });
    const cookiebot = within(form()).getByRole('radio', { name: 'Cookiebot' });
    expect(cookiebot.getAttribute('aria-describedby')).not.toBeNull();
    expect(within(form()).getByText(/before analytics, error tracking and ads/)).toBeDefined();
    await user.click(cookiebot);
    const idField = within(form()).getByRole('textbox', { name: /^Cookiebot Domain Group ID/ });
    expect(within(form()).getByText(/Your scripts: the data-cbid value/)).toBeDefined();

    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await within(form()).findByText('Enter the Domain Group ID Cookiebot gave this website.'),
    ).toBeDefined();
    await user.type(idField, 'not-a-uuid');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(
      await within(form()).findByText(
        'Enter the Domain Group ID as Cookiebot shows it, like 12345678-90ab-cdef-1234-567890abcdef.',
      ),
    ).toBeDefined();
    expect(api.saveConsentSettings).not.toHaveBeenCalled();

    await user.clear(idField);
    await user.type(idField, id);
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.saveConsentSettings).toHaveBeenCalledWith({
        requireConsent: true,
        tool: 'COOKIEBOT',
        toolId: id,
        withoutConsent: 'NO_PROVIDER_ADS',
        updatedAt: '2026-12-10T10:00:00.000Z',
      });
    });
  });

  it('asks before it stops asking visitors for consent', async () => {
    const user = renderInPanel(<AdConsentScreen />, MANAGER);
    await screen.findByRole('form', { name: 'Consent' });
    await user.click(within(form()).getByRole('switch', { name: 'Ask for consent' }));
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    const ask = await screen.findByRole('alertdialog', {
      name: 'Stop asking visitors for consent?',
    });
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(api.saveConsentSettings).not.toHaveBeenCalled();

    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    const again = await screen.findByRole('alertdialog', {
      name: 'Stop asking visitors for consent?',
    });
    await user.click(within(again).getByRole('button', { name: 'Stop asking' }));
    await waitFor(() => {
      expect(api.saveConsentSettings).toHaveBeenCalledWith({
        requireConsent: false,
        tool: 'NONE',
        toolId: null,
        withoutConsent: 'NO_PROVIDER_ADS',
        updatedAt: '2026-12-10T10:00:00.000Z',
      });
    });
  });

  it('saves the behaviour without consent with no question asked', async () => {
    const user = renderInPanel(<AdConsentScreen />, MANAGER);
    await screen.findByRole('form', { name: 'Consent' });
    await user.click(
      within(form()).getByRole('radio', { name: 'Show non-personalised provider ads' }),
    );
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.saveConsentSettings).toHaveBeenCalledWith(
        expect.objectContaining({ requireConsent: true, withoutConsent: 'NON_PERSONALISED' }),
      );
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
