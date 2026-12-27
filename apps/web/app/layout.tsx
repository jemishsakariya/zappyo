import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { JSX, ReactNode } from 'react';

import { StyleNonce, ToastProvider } from '@zappyo/ui';

import { AdServicesProvider } from '@/features/ads';
import { AnalyticsRoot } from '@/features/analytics';
import {
  ConsentModeScript,
  ConsentProvider,
  CookiebotScript,
  CookieSettingsButton,
} from '@/features/consent';
import { BrowserErrorMonitoring } from '@/features/monitoring';
import { loadBrand, loadSiteNavigation, SidebarScript, SiteShell } from '@/features/navigation';
import {
  buildSiteMetadata,
  JsonLd,
  loadSiteSeo,
  organizationJsonLd,
  webSiteJsonLd,
} from '@/features/seo';
import { accentAttributeOf, loadDefaultTheme, loadSiteAccent, ThemeScript } from '@/features/theme';
import { accountsOpen } from '@/lib/accounts';
import { loadAdsConfig } from '@/lib/ads-config';
import { loadAnalyticsSettings } from '@/lib/analytics-settings';
import { getConfig } from '@/lib/config';
import { bricolage, jetbrainsMono } from '@/lib/fonts';
import { requestNonce } from '@/lib/request-nonce';
import { submissionsOpen } from '@/lib/submissions';

import '@/styles/globals.css';

/**
 * The defaults every page starts from (`buildSiteMetadata`): the canonical origin as the base address, the
 * verification codes, the icons and manifest, and the robots rule. Only production allows indexing
 * (`WEB_ALLOW_INDEXING`); every other environment tells search engines `noindex, nofollow` on every page.
 * Each page sets its own title, description, canonical and sharing tags through `features/seo`.
 */
export async function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata((await loadSiteSeo()).siteMetadata);
}

type RootLayoutProps = {
  children: ReactNode;
};

/** The root of every page: `<html>` with the font variables, the scripts that run before paint, and the shell. */
export default async function RootLayout({ children }: RootLayoutProps): Promise<JSX.Element> {
  // Pages render per request and read their API data from the tagged data cache (FE-0012). This also
  // keeps `next build` from calling the API.
  await connection();
  const [
    defaultTheme,
    accent,
    brand,
    navigation,
    registrationEnabled,
    isSubmissionOpen,
    { siteFacts },
    nonce,
    adsConfig,
    analytics,
  ] = await Promise.all([
    loadDefaultTheme(),
    loadSiteAccent(),
    loadBrand(),
    loadSiteNavigation(),
    accountsOpen(),
    submissionsOpen(),
    loadSiteSeo(),
    requestNonce(),
    loadAdsConfig(),
    loadAnalyticsSettings(),
  ]);

  // The server sends the site default; the theme script swaps in a saved choice before first paint, which
  // is why React must not warn that `data-theme` changed before hydration. The accent is the admins'
  // choice for everyone (P8-FE-11): purple, the default, sets no attribute.
  // `<body>` has it too: browser extensions (ColorZilla, Grammarly, ...) add attributes to it before React
  // starts. It covers only that element's own attributes; a real mismatch inside the page still warns.
  return (
    <html
      lang="en"
      data-theme={defaultTheme}
      data-accent={accentAttributeOf(accent)}
      className={`${bricolage.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Consent Mode's defaults (everything denied) come before any other script. */}
        <ConsentModeScript nonce={nonce} />
        {/* Cookiebot, only while it is the chosen tool (P8-FE-13); it answers after the page loads. */}
        {adsConfig.consent.tool === 'COOKIEBOT' ? (
          <CookiebotScript toolId={adsConfig.consent.toolId} nonce={nonce} />
        ) : null}
        <ThemeScript nonce={nonce} />
        <SidebarScript nonce={nonce} />
      </head>
      <body suppressHydrationWarning>
        <StyleNonce nonce={nonce} />
        <JsonLd nodes={[organizationJsonLd(siteFacts), webSiteJsonLd(siteFacts)]} nonce={nonce} />
        <ToastProvider>
          {/* Every ad slot and ad break reads the visitor's consent and uses one provider registry. */}
          <ConsentProvider settings={adsConfig.consent}>
            <AdServicesProvider
              providers={adsConfig.providers}
              testMode={adsConfig.testMode}
              mediaOrigin={getConfig().mediaOrigin}
            >
              {/* The menus come from the admin panel, the sidebar's categories from the catalogue. "Log
                  in" shows only while player accounts are open; "Cookie settings" only with a tool;
                  the footer's links to submit a game only while submissions are open. */}
              <SiteShell
                brand={brand}
                navigation={navigation}
                registrationEnabled={registrationEnabled}
                submissionsOpen={isSubmissionOpen}
                footerAction={adsConfig.consent.tool === 'NONE' ? null : <CookieSettingsButton />}
              >
                {children}
              </SiteShell>
            </AdServicesProvider>
            {/* Our own analytics and the optional Google Analytics, which waits for consent. */}
            <AnalyticsRoot
              switches={analytics.switches}
              googleAnalyticsId={analytics.googleAnalyticsId}
              logsDroppedEvents={analytics.logsDroppedEvents}
            />
            {/* The browser error tracker, also only with consent and a DSN (P8-FE-08). */}
            <BrowserErrorMonitoring settings={getConfig().monitoring} />
          </ConsentProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
