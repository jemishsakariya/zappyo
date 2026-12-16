import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ConsentSettings } from '../lib/consent-rules';
import { STUB_CONSENT_COOKIE } from '../lib/stub-consent';
import { ConsentModeScript } from './consent-mode-script';
import { ConsentProvider, statusOf, useConsent } from './consent-provider';
import { CookieSettingsButton } from './cookie-settings-button';

const STUB: ConsentSettings = {
  requireConsent: true,
  tool: 'STUB',
  toolId: null,
  withoutConsent: 'NO_PROVIDER_ADS',
};
const NONE: ConsentSettings = { ...STUB, tool: 'NONE' };

afterEach(() => {
  document.cookie = `${STUB_CONSENT_COOKIE}=; max-age=0; path=/`;
  vi.unstubAllGlobals();
});

/** Shows what the page's parts read. */
function Probe() {
  const { consent, status } = useConsent();
  return (
    <p data-testid="probe">
      {status} {consent.adsAllowed ? 'ads' : 'no-ads'}{' '}
      {consent.personalisedAdsAllowed ? 'personalised' : 'plain'}
    </p>
  );
}

function renderWith(settings: ConsentSettings) {
  return render(
    <ConsentProvider settings={settings}>
      <Probe />
      <footer>
        <CookieSettingsButton />
      </footer>
    </ConsentProvider>,
  );
}

describe('ConsentProvider with the STUB tool', () => {
  it('shows the test banner while the visitor has not answered, with consent pending', () => {
    renderWith(STUB);
    expect(screen.getByRole('region', { name: 'Cookies and ads (test banner)' })).toBeTruthy();
    expect(screen.getByTestId('probe').textContent).toBe('pending no-ads plain');
  });

  it('keeps each answer in its cookie and settles the consent', () => {
    renderWith(STUB);
    fireEvent.click(screen.getByRole('button', { name: 'Non-personalised ads only' }));
    expect(screen.queryByRole('region', { name: 'Cookies and ads (test banner)' })).toBeNull();
    expect(screen.getByTestId('probe').textContent).toBe('settled ads plain');
    expect(document.cookie).toContain(`${STUB_CONSENT_COOKIE}=non_personalised`);
  });

  it('reads a stored answer without showing the banner, and Cookie settings opens it again', () => {
    document.cookie = `${STUB_CONSENT_COOKIE}=all; path=/`;
    renderWith(STUB);
    expect(screen.queryByRole('region', { name: 'Cookies and ads (test banner)' })).toBeNull();
    expect(screen.getByTestId('probe').textContent).toBe('settled ads personalised');

    fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refuse' }));
    expect(screen.getByTestId('probe').textContent).toBe('settled no-ads plain');
  });

  it('tells Consent Mode each settled answer', () => {
    const gtag = vi.fn();
    vi.stubGlobal('gtag', gtag);
    renderWith(STUB);
    expect(gtag).not.toHaveBeenCalled();
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Accept all' }));
    });
    expect(gtag).toHaveBeenLastCalledWith(
      'consent',
      'update',
      expect.objectContaining({ ad_storage: 'granted' }),
    );
  });

  it('draws no banner and an unknown consent on the server', () => {
    const html = renderToString(
      <ConsentProvider settings={STUB}>
        <Probe />
      </ConsentProvider>,
    );
    expect(html).not.toContain('test banner');
    expect(html.replaceAll('<!-- -->', '')).toContain('unknown no-ads plain');
  });
});

describe('ConsentProvider without a tool', () => {
  it('draws no banner and no Cookie settings, and follows the admin’s rules', () => {
    renderWith(NONE);
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cookie settings' })).toBeNull();
    expect(screen.getByTestId('probe').textContent).toBe('settled no-ads plain');
  });

  it('allows ads when the admins do not require consent', () => {
    renderWith({ ...NONE, requireConsent: false });
    expect(screen.getByTestId('probe').textContent).toBe('settled ads personalised');
  });
});

describe('statusOf', () => {
  it('is unknown before the page runs, pending only while consent is required and unanswered', () => {
    expect(statusOf(STUB, null)).toBe('unknown');
    expect(statusOf(STUB, { status: 'pending' })).toBe('pending');
    expect(statusOf({ ...STUB, requireConsent: false }, { status: 'pending' })).toBe('settled');
    expect(statusOf(STUB, { status: 'failed' })).toBe('settled');
  });
});

describe('ConsentModeScript', () => {
  it('denies everything by default, with the request’s nonce', () => {
    const html = renderToString(<ConsentModeScript nonce="abc" />);
    expect(html).toContain('nonce="abc"');
    expect(html).toContain("gtag('consent','default'");
    expect(html).toContain('"ad_storage":"denied"');
  });
});
