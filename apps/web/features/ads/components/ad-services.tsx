'use client';

import { createContext, useContext, useState, type JSX, type ReactNode } from 'react';

import {
  createAdProviderRegistry,
  createAdsenseDisplayProvider,
  createInternalPromoProvider,
  createTestAdProvider,
  type AdLoadResult,
  type AdProviderName,
  type AdProviderRegistry,
  type ConsentState,
} from '@zappyo/ad-providers';
import type { PublicAdProvider } from '@zappyo/validation';

import { reportAdOutcome } from '../lib/ad-outcome-report';
import { readTestAdOutcomes } from '../lib/test-ad-outcomes';

/** The page's ad providers: one registry for every slot and ad break, each provider loaded once. */
export type AdServices = {
  readonly registry: AdProviderRegistry;
  /**
   * Loads the provider with its public configuration, once. A load that could not happen yet (no consent)
   * is tried again on the next call; any other result is kept.
   */
  readonly load: (provider: AdProviderName, consent: ConsentState) => Promise<AdLoadResult>;
};

export type AdServicesSettings = {
  /** The enabled providers with their public ids (`providers` of the public ad configuration). */
  readonly providers: readonly PublicAdProvider[];
  readonly testMode: boolean;
  /** The origin of the site's media host, whose campaign images `internal_promo` may use (config). */
  readonly mediaOrigin: string;
};

/** The registry and the loader for these settings. Browser only: the adapters use the page's document. */
export function createAdServices(settings: AdServicesSettings): AdServices {
  const registry = createAdProviderRegistry({
    adapters: [
      createTestAdProvider(),
      createInternalPromoProvider({ mediaOrigins: [settings.mediaOrigin] }),
      createAdsenseDisplayProvider(),
    ],
    onOutcome: reportAdOutcome,
  });
  const loads = new Map<AdProviderName, Promise<AdLoadResult>>();

  function configOf(provider: AdProviderName): unknown {
    if (provider === 'test') {
      return settings.testMode ? readTestAdOutcomes(document.cookie) : null;
    }
    const entry = settings.providers.find((candidate) => candidate.key === provider);
    if (provider === 'adsense_display') {
      return { publisherId: entry?.publisherId ?? '' };
    }
    return {};
  }

  return {
    registry,
    load: async (provider, consent) => {
      const known = loads.get(provider);
      if (known !== undefined) {
        return known;
      }
      const loading = registry.load(provider, configOf(provider), consent);
      loads.set(provider, loading);
      const result = await loading;
      if (result.outcome === 'no_consent') {
        loads.delete(provider);
      }
      return result;
    },
  };
}

const AdServicesContext = createContext<(() => AdServices) | null>(null);

/** The page's ad services, made on first use in the browser; `null` outside an `AdServicesProvider`. */
export function useAdServices(): (() => AdServices) | null {
  return useContext(AdServicesContext);
}

type AdServicesProviderProps = AdServicesSettings & { readonly children: ReactNode };

/** Gives every slot and the player the same registry. Nothing is created until a slot asks. */
export function AdServicesProvider({
  providers,
  testMode,
  mediaOrigin,
  children,
}: AdServicesProviderProps): JSX.Element {
  const [get] = useState(() => {
    let services: AdServices | null = null;
    return (): AdServices => {
      services ??= createAdServices({ providers, testMode, mediaOrigin });
      return services;
    };
  });
  return <AdServicesContext.Provider value={get}>{children}</AdServicesContext.Provider>;
}
