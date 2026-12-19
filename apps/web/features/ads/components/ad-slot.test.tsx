import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PublicAdsConfig } from '@zappyo/validation';

import { ConsentProvider, STUB_CONSENT_COOKIE } from '@/features/consent';
import { ADS_OFF_CONFIG, testModeAdsConfig, testPlacement } from '@/test/fixtures/ads-config';

import { TEST_AD_OUTCOMES_COOKIE } from '../lib/test-ad-outcomes';
import { AdServicesProvider } from './ad-services';
import { AdSlot } from './ad-slot';

/** What the stub observer calls: only `isIntersecting` is read. */
type NearCallback = (entries: readonly { isIntersecting: boolean }[]) => void;

/**
 * The observers the slots made: with the near-window margin, to say when their slot comes near; without
 * one, to say when an emptied slot leaves the screen.
 */
let observers: { callback: NearCallback; options: IntersectionObserverInit | undefined }[] = [];

beforeEach(() => {
  observers = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: NearCallback, options?: IntersectionObserverInit) {
        observers.push({ callback, options });
      }
      observe(): void {}
      disconnect(): void {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = `${TEST_AD_OUTCOMES_COOKIE}=; max-age=0; path=/`;
  document.cookie = `${STUB_CONSENT_COOKIE}=; max-age=0; path=/`;
  for (const script of document.head.querySelectorAll('script')) {
    script.remove();
  }
});

/** What the test provider answers on this page, through its cookie. */
function setTestOutcomes(outcomes: object): void {
  document.cookie = `${TEST_AD_OUTCOMES_COOKIE}=${encodeURIComponent(JSON.stringify(outcomes))}; path=/`;
}

/** Every slot on the page comes near the window. */
function scrollNear(): void {
  act(() => {
    for (const { callback } of observers) {
      callback([{ isIntersecting: true }]);
    }
  });
}

/**
 * The emptied slots are seen on the screen (`true`) or have left it (`false`). Waits first for the observer
 * an emptied slot makes in an effect, which can run a moment after the slot shows `emptied`.
 */
async function onScreen(isIntersecting: boolean): Promise<void> {
  await waitFor(() => {
    expect(observers.some(({ options }) => options === undefined)).toBe(true);
  });
  act(() => {
    for (const { callback, options } of observers) {
      if (options === undefined) {
        callback([{ isIntersecting }]);
      }
    }
  });
}

function Page({ config, children }: { config: PublicAdsConfig; children: ReactNode }) {
  return (
    <ConsentProvider settings={config.consent}>
      <AdServicesProvider
        providers={config.providers}
        testMode={config.testMode}
        mediaOrigin="https://media.zappyo.test"
      >
        {children}
      </AdServicesProvider>
    </ConsentProvider>
  );
}

const BELOW_PLAYER = testPlacement('game_below_player');
const TEST_MODE = testModeAdsConfig([BELOW_PLAYER]);
const GAME = { isAdsEnabled: true, ageClassification: 'ALL_AGES' as const };

describe('AdSlot', () => {
  it('draws nothing at all while ads are off: no box, no label, no space', () => {
    const { container } = render(
      <AdSlot config={ADS_OFF_CONFIG} placement="game_below_player" pageType="game" game={GAME} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('draws nothing for a placement on another page type, or for a game with ads off', () => {
    const other = render(
      <AdSlot config={TEST_MODE} placement="game_below_player" pageType="home" />,
    );
    expect(other.container.innerHTML).toBe('');
    const noAds = render(
      <AdSlot
        config={TEST_MODE}
        placement="game_below_player"
        pageType="game"
        game={{ ...GAME, isAdsEnabled: false }}
      />,
    );
    expect(noAds.container.innerHTML).toBe('');
  });

  it('reserves the placement’s size for each device before anything loads, under its label', () => {
    render(
      <Page config={TEST_MODE}>
        <AdSlot config={TEST_MODE} placement="game_below_player" pageType="game" game={GAME} />
      </Page>,
    );
    expect(screen.getByText('Advertisement')).toBeTruthy();
    const box = screen.getByTestId('ad-box');
    const slot = box.parentElement;
    expect(slot?.getAttribute('data-ad-state')).toBe('waiting');
    expect(slot?.getAttribute('style')).toBe(
      '--ad-w: 728px; --ad-h: 90px; --ad-w-phone: 320px; --ad-h-phone: 100px;',
    );
    expect(box.className).toContain('h-(--ad-h-phone)');
    expect(box.className).toContain('tablet:h-(--ad-h)');
    expect(slot?.className).toContain('flex');
  });

  it('hides a desktop-only placement on phones with a breakpoint class', () => {
    const config = testModeAdsConfig([{ ...BELOW_PLAYER, devices: ['DESKTOP'] }]);
    render(
      <Page config={config}>
        <AdSlot config={config} placement="game_below_player" pageType="game" game={GAME} />
      </Page>,
    );
    expect(screen.getByTestId('ad-box').parentElement?.className).toContain('hidden tablet:flex');
  });

  it('asks the provider only once the slot is near the window, then shows the ad', async () => {
    setTestOutcomes({ delayMs: 0 });
    render(
      <Page config={TEST_MODE}>
        <AdSlot config={TEST_MODE} placement="game_below_player" pageType="game" game={GAME} />
      </Page>,
    );
    const box = screen.getByTestId('ad-box');
    expect(observers[0]?.options?.rootMargin).toBe('200px 0px');
    expect(box.textContent).toBe('');

    scrollNear();
    await waitFor(() => {
      expect(box.parentElement?.getAttribute('data-ad-state')).toBe('filled');
    });
    expect(box.textContent).toContain('Test ad · game_below_player');
  });

  it.each(['unfilled', 'blocked', 'error', 'timeout'])(
    'gives the slot up when the provider answers %s: the label at once, the room once off the screen',
    async (display) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      setTestOutcomes({ display, delayMs: 0 });
      const { container } = render(
        <Page config={TEST_MODE}>
          <AdSlot config={TEST_MODE} placement="game_below_player" pageType="game" game={GAME} />
        </Page>,
      );
      scrollNear();
      // A provider that never answers is given up at the registry's time limit.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(11_000);
      });
      const slot = screen.getByTestId('ad-box').parentElement;
      await waitFor(() => {
        expect(slot?.getAttribute('data-ad-state')).toBe('emptied');
      });
      vi.useRealTimers();
      expect(slot?.getAttribute('aria-hidden')).toBe('true');
      expect(screen.getByText('Advertisement').className).toContain('invisible');
      expect(screen.getByTestId('ad-box').textContent).toBe('');

      // Still seen: the room stays, so nothing under it moves.
      await onScreen(true);
      expect(slot?.getAttribute('data-ad-state')).toBe('emptied');
      // Off the screen: label and box go together.
      await onScreen(false);
      await waitFor(() => {
        expect(container.innerHTML).toBe('');
      });
    },
  );

  it('closes at once in a browser that cannot tell when the slot is off the screen', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    setTestOutcomes({ display: 'unfilled', delayMs: 0 });
    const { container } = render(
      <Page config={TEST_MODE}>
        <AdSlot config={TEST_MODE} placement="game_below_player" pageType="game" game={GAME} />
      </Page>,
    );
    await waitFor(() => {
      expect(container.innerHTML).toBe('');
    });
  });

  it('loads no AdSense script before the visitor answers the consent banner', async () => {
    const config: PublicAdsConfig = {
      ...ADS_OFF_CONFIG,
      isEnabled: true,
      providers: [
        { key: 'adsense_display', publisherId: 'ca-pub-1234567890123456', adChannelId: null },
      ],
      placements: [{ ...BELOW_PLAYER, filledBy: 'adsense_display', unitId: '1234567890' }],
      consent: {
        requireConsent: true,
        tool: 'STUB',
        toolId: null,
        withoutConsent: 'NO_PROVIDER_ADS',
      },
    };
    const adsense = (): number =>
      document.head.querySelectorAll('script[src*="googlesyndication"]').length;
    render(
      <Page config={config}>
        <AdSlot config={config} placement="game_below_player" pageType="game" game={GAME} />
      </Page>,
    );
    scrollNear();
    expect(await screen.findByRole('button', { name: 'Accept all' })).toBeTruthy();
    expect(screen.getByTestId('ad-box').parentElement?.getAttribute('data-ad-state')).toBe(
      'waiting',
    );
    expect(adsense()).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Accept all' }));
    await waitFor(() => {
      expect(adsense()).toBe(1);
    });
  });

  it('collapses an AdSense slot without loading anything when the visitor refuses', async () => {
    const config: PublicAdsConfig = {
      ...ADS_OFF_CONFIG,
      isEnabled: true,
      providers: [
        { key: 'adsense_display', publisherId: 'ca-pub-1234567890123456', adChannelId: null },
      ],
      placements: [{ ...BELOW_PLAYER, filledBy: 'adsense_display', unitId: '1234567890' }],
      consent: {
        requireConsent: true,
        tool: 'STUB',
        toolId: null,
        withoutConsent: 'NO_PROVIDER_ADS',
      },
    };
    render(
      <Page config={config}>
        <AdSlot config={config} placement="game_below_player" pageType="game" game={GAME} />
      </Page>,
    );
    scrollNear();
    fireEvent.click(await screen.findByRole('button', { name: 'Refuse' }));
    await waitFor(() => {
      expect(screen.getByTestId('ad-box').parentElement?.getAttribute('data-ad-state')).toBe(
        'emptied',
      );
    });
    await onScreen(false);
    await waitFor(() => {
      expect(screen.queryByTestId('ad-box')).toBeNull();
    });
    expect(document.head.querySelectorAll('script[src*="googlesyndication"]')).toHaveLength(0);
  });

  it('keeps no space for a tracking provider while consent is required and no tool can ask', () => {
    const config: PublicAdsConfig = {
      ...ADS_OFF_CONFIG,
      isEnabled: true,
      providers: [
        { key: 'adsense_display', publisherId: 'ca-pub-1234567890123456', adChannelId: null },
      ],
      placements: [{ ...BELOW_PLAYER, filledBy: 'adsense_display', unitId: '1234567890' }],
    };
    const { container } = render(
      <AdSlot config={config} placement="game_below_player" pageType="game" game={GAME} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('draws nothing outside the site’s layout, where no ad services can fill it', () => {
    const { container } = render(
      <AdSlot config={TEST_MODE} placement="game_below_player" pageType="game" game={GAME} />,
    );
    expect(container.innerHTML).toBe('');
  });
});
