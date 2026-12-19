import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ConsentSettings } from '../lib/consent-rules';
import { STUB_CONSENT_COOKIE } from '../lib/stub-consent';
import { ConsentModeScript } from './consent-mode-script';
import { ConsentProvider, statusOf, useConsent } from './consent-provider';
import { CookieSettingsButton } from './cookie-settings-button';
import { CookiebotScript } from './cookiebot-script';

const STUB: ConsentSettings = {
  requireConsent: true,
  tool: 'STUB',
  toolId: null,
  withoutConsent: 'NO_PROVIDER_ADS',
};
const NONE: ConsentSettings = { ...STUB, tool: 'NONE' };
const DOMAIN_GROUP_ID = '3f2a8c1e-5b7d-4e9f-a1c2-6d8e0b4f7a93';
const COOKIEBOT: ConsentSettings = { ...STUB, tool: 'COOKIEBOT', toolId: DOMAIN_GROUP_ID };

afterEach(() => {
  document.cookie = `${STUB_CONSENT_COOKIE}=; max-age=0; path=/`;
  Reflect.deleteProperty(window, 'Cookiebot');
  vi.unstubAllGlobals();
});

/** Shows what the page's parts read. */
function Probe() {
  const { consent, status } = useConsent();
  return (
    <p data-testid="probe">
      {status} {consent.adsAllowed ? 'ads' : 'no-ads'}{' '}
      {consent.personalisedAdsAllowed ? 'personalised' : 'plain'}{' '}
      {consent.analyticsAllowed ? 'analytics' : 'no-analytics'}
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
    expect(screen.getByTestId('probe').textContent).toBe('pending no-ads plain no-analytics');
  });

  it('keeps each answer in its cookie and settles the consent', () => {
    renderWith(STUB);
    fireEvent.click(screen.getByRole('button', { name: 'Non-personalised ads only' }));
    expect(screen.queryByRole('region', { name: 'Cookies and ads (test banner)' })).toBeNull();
    expect(screen.getByTestId('probe').textContent).toBe('settled ads plain no-analytics');
    expect(document.cookie).toContain(`${STUB_CONSENT_COOKIE}=non_personalised`);
  });

  it('reads a stored answer without showing the banner, and Cookie settings opens it again', () => {
    document.cookie = `${STUB_CONSENT_COOKIE}=all; path=/`;
    renderWith(STUB);
    expect(screen.queryByRole('region', { name: 'Cookies and ads (test banner)' })).toBeNull();
    expect(screen.getByTestId('probe').textContent).toBe('settled ads personalised analytics');

    fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refuse' }));
    expect(screen.getByTestId('probe').textContent).toBe('settled no-ads plain no-analytics');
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
    expect(html.replaceAll('<!-- -->', '')).toContain('unknown no-ads plain no-analytics');
  });
});

/** Sets what `window.Cookiebot` says and fires one of its events, as Cookiebot's script does. */
function cookiebotAnswers(
  event: string,
  consent: { statistics: boolean; marketing: boolean },
  renew = vi.fn(),
): void {
  act(() => {
    Reflect.set(window, 'Cookiebot', {
      hasResponse: true,
      consent: { necessary: true, preferences: false, ...consent },
      renew,
    });
    window.dispatchEvent(new Event(event));
  });
}

describe('ConsentProvider with Cookiebot (P8-FE-13)', () => {
  it('waits for Cookiebot, draws no banner of its own and allows nothing until it answers', () => {
    renderWith(COOKIEBOT);
    expect(screen.getByTestId('probe').textContent).toBe('pending no-ads plain no-analytics');
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('follows each answer: accept, then a withdrawal, then statistics only', () => {
    const gtag = vi.fn();
    vi.stubGlobal('gtag', gtag);
    renderWith(COOKIEBOT);
    expect(gtag).not.toHaveBeenCalled();

    cookiebotAnswers('CookiebotOnAccept', { statistics: true, marketing: true });
    expect(screen.getByTestId('probe').textContent).toBe('settled ads personalised analytics');
    expect(gtag).toHaveBeenLastCalledWith(
      'consent',
      'update',
      expect.objectContaining({ analytics_storage: 'granted', ad_storage: 'granted' }),
    );

    cookiebotAnswers('CookiebotOnDecline', { statistics: false, marketing: false });
    expect(screen.getByTestId('probe').textContent).toBe('settled no-ads plain no-analytics');
    expect(gtag).toHaveBeenLastCalledWith(
      'consent',
      'update',
      expect.objectContaining({ analytics_storage: 'denied', ad_storage: 'denied' }),
    );

    cookiebotAnswers('CookiebotOnAccept', { statistics: true, marketing: false });
    expect(screen.getByTestId('probe').textContent).toBe('settled no-ads plain analytics');
  });

  it('reads an answer given before the page ran, and Cookie settings opens Cookiebot again', () => {
    const renew = vi.fn();
    Reflect.set(window, 'Cookiebot', {
      hasResponse: true,
      consent: { necessary: true, preferences: false, statistics: true, marketing: false },
      renew,
    });
    renderWith(COOKIEBOT);
    expect(screen.getByTestId('probe').textContent).toBe('settled no-ads plain analytics');
    fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }));
    expect(renew).toHaveBeenCalledOnce();
  });

  it('applies the admin’s rule for ads after Cookiebot’s marketing is refused', () => {
    renderWith({ ...COOKIEBOT, withoutConsent: 'NON_PERSONALISED' });
    cookiebotAnswers('CookiebotOnConsentReady', { statistics: false, marketing: false });
    expect(screen.getByTestId('probe').textContent).toBe('settled ads plain no-analytics');
  });
});

describe('CookiebotScript', () => {
  it('loads Cookiebot with its Domain Group ID, the nonce and the chosen attributes', () => {
    const html = renderToString(<CookiebotScript toolId={DOMAIN_GROUP_ID} nonce="abc" />);
    expect(html).toContain('id="Cookiebot"');
    expect(html).toContain('src="https://consent.cookiebot.com/uc.js"');
    expect(html).toContain(`data-cbid="${DOMAIN_GROUP_ID}"`);
    expect(html).toContain('data-blockingmode="none"');
    expect(html).toContain('data-consentmode="disabled"');
    expect(html).toContain('nonce="abc"');
    expect(html).toContain('async');
  });

  it('draws nothing without a valid Domain Group ID', () => {
    expect(renderToString(<CookiebotScript toolId={null} nonce="abc" />)).toBe('');
    expect(renderToString(<CookiebotScript toolId="site-id" nonce="abc" />)).toBe('');
  });
});

describe('ConsentProvider without a tool', () => {
  it('draws no banner and no Cookie settings, and follows the admin’s rules', () => {
    renderWith(NONE);
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cookie settings' })).toBeNull();
    expect(screen.getByTestId('probe').textContent).toBe('settled no-ads plain no-analytics');
  });

  it('allows ads when the admins do not require consent', () => {
    renderWith({ ...NONE, requireConsent: false });
    expect(screen.getByTestId('probe').textContent).toBe('settled ads personalised analytics');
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
