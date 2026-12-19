/**
 * Consent (P5-FE-06; kyp/frontend/ads-and-consent.md section 6): the tool's answer turned into one
 * `ConsentState`, the admin's consent rules, Cookiebot (P8-FE-13: its script and adapter), the `STUB` tool
 * for development and tests with its banner, the footer's "Cookie settings" control, and the Google
 * Consent Mode defaults, rendered first in `<head>`.
 */
export { ConsentModeScript } from './components/consent-mode-script';
export {
  ConsentProvider,
  statusOf,
  useConsent,
  type ConsentContextValue,
  type ConsentStatus,
} from './components/consent-provider';
export { CookiebotScript } from './components/cookiebot-script';
export { CookieSettingsButton } from './components/cookie-settings-button';
export { StubConsentBanner } from './components/stub-consent-banner';
export { FULL_CONSENT, NO_CONSENT, type ConsentState } from '@zappyo/ad-providers';
export type { ConsentToolAdapter } from './lib/consent-adapter';
export {
  buildConsentModeDefaultScript,
  CONSENT_MODE_DENIED,
  CONSENT_MODE_WAIT_FOR_UPDATE_MS,
  consentModeSignalsOf,
} from './lib/consent-mode';
export { effectiveConsent, type ConsentSettings } from './lib/consent-rules';
export {
  CONSENT_MODE_TYPES,
  ConsentSignalsSchema,
  consentStateFromReading,
  consentStateFromSignals,
  isSameReading,
  keepSameReading,
  readConsentSignals,
  type ConsentModeType,
  type ConsentSignals,
  type ConsentToolReading,
} from './lib/consent-signals';
export {
  COOKIEBOT_EVENTS,
  COOKIEBOT_SCRIPT_ID,
  COOKIEBOT_SCRIPT_URL,
  cookiebotDomainGroupIdOf,
  cookiebotReading,
  cookiebotSignals,
  createCookiebotConsentAdapter,
  type CookiebotCategories,
  type CookiebotHost,
} from './lib/cookiebot';
export {
  createStubConsentAdapter,
  readStubConsentCookie,
  STUB_CONSENT_CHOICES,
  STUB_CONSENT_COOKIE,
  STUB_CONSENT_MAX_AGE_SECONDS,
  StubConsentChoiceSchema,
  stubConsentCookieOf,
  stubConsentReading,
  stubConsentSignals,
  type StubConsentAdapter,
  type StubConsentChoice,
  type StubConsentStore,
} from './lib/stub-consent';
