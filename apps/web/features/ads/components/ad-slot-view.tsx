'use client';

import { useEffect, useRef, useState, type JSX } from 'react';

import { cn } from '@zappyo/ui';

import { useConsent } from '@/features/consent';

import { needsConsent, type AdSlotFill } from '../lib/ad-slot-decision';
import { AD_BOX_CLASS, adSlotDeviceClass, adSlotStyle } from '../lib/ad-slot-style';
import { fillSlot, requestConsentOf } from '../lib/fill-slot';
import { useAdServices } from './ad-services';

/** How far below the window a slot starts asking for its ad. */
export const NEAR_VIEWPORT_MARGIN = '200px 0px';

/**
 * `waiting`: reserved and empty; `filled`: the ad shows; `emptied`: no ad came while the slot was on the
 * screen, so it keeps its room, empty and unlabelled, until it is off the screen; `collapsed`: nothing is
 * drawn any more.
 */
export type AdSlotPhase = 'waiting' | 'filled' | 'emptied' | 'collapsed';

type AdSlotViewProps = {
  /** The server's decision for this slot (`decideAdSlot`). */
  readonly fill: AdSlotFill;
};

/**
 * The slot in the browser (ads-and-consent.md section 3): the label and the reserved box from the first
 * HTML, then, once the slot is near the window and consent allows the provider, the ad. Anything but a
 * filled box (no fill, blocked, an error, a timeout, no consent) gives the slot up without moving the page:
 * the label goes at once, and the room goes in one step as soon as no part of the slot is on the screen
 * (at once when it is already off it). Closing it while it is seen would push the content under it up.
 */
export function AdSlotView({ fill }: AdSlotViewProps): JSX.Element | null {
  const [phase, setPhase] = useState<AdSlotPhase>('waiting');
  // A browser without the observer asks at once, as if the slot were near.
  const [isNear, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  const slotRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const hasStarted = useRef(false);
  const isMounted = useRef(true);
  const getServices = useAdServices();
  const { consent, status } = useConsent();

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    if (box === null || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: NEAR_VIEWPORT_MARGIN },
    );
    observer.observe(box);
    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    if (!isNear || box === null || hasStarted.current || getServices === null) {
      return;
    }
    // A provider that tracks waits until the visitor's consent is known; our own ads do not wait.
    if (needsConsent(fill.provider) && status !== 'settled') {
      return;
    }
    hasStarted.current = true;
    const services = getServices();
    void fillSlot(services, box, fill, requestConsentOf(fill, consent)).then((outcome) => {
      if (!isMounted.current) {
        return;
      }
      if (outcome === 'filled') {
        setPhase('filled');
      } else {
        services.registry.clear(fill.provider, box);
        // A browser without the observer cannot tell when the slot is off the screen: it closes at once.
        setPhase(typeof IntersectionObserver === 'undefined' ? 'collapsed' : 'emptied');
      }
    });
  }, [isNear, status, consent, fill, getServices]);

  useEffect(() => {
    const slot = slotRef.current;
    if (phase !== 'emptied' || slot === null) {
      return undefined;
    }
    // Without a margin the observer watches the screen itself; its first answer comes at once.
    const observer = new IntersectionObserver((entries) => {
      if (entries.every((entry) => !entry.isIntersecting)) {
        setPhase('collapsed');
        observer.disconnect();
      }
    });
    observer.observe(slot);
    return () => {
      observer.disconnect();
    };
  }, [phase]);

  // Without the page's ad services (outside the site's layout) nothing could fill the slot.
  if (phase === 'collapsed' || getServices === null) {
    return null;
  }
  const isEmptied = phase === 'emptied';
  return (
    <div
      ref={slotRef}
      aria-hidden={isEmptied ? true : undefined}
      data-ad-placement={fill.placementKey}
      data-ad-provider={fill.provider}
      data-ad-state={phase}
      style={adSlotStyle(fill.sizes)}
      className={cn('flex-col items-center gap-1.5 py-1', adSlotDeviceClass(fill.devices))}
    >
      <span className={cn('label-mono-xs text-mute', isEmptied && 'invisible')}>Advertisement</span>
      <div ref={boxRef} data-testid="ad-box" className={AD_BOX_CLASS} />
    </div>
  );
}
