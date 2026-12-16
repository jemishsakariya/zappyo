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

/** `waiting`: reserved and empty; `filled`: the ad shows; `collapsed`: nothing is drawn any more. */
export type AdSlotPhase = 'waiting' | 'filled' | 'collapsed';

type AdSlotViewProps = {
  /** The server's decision for this slot (`decideAdSlot`). */
  readonly fill: AdSlotFill;
};

/**
 * The slot in the browser (ads-and-consent.md section 3): the label and the reserved box from the first
 * HTML, then, once the slot is near the window and consent allows the provider, the ad. Anything but a
 * filled box (no fill, blocked, an error, a timeout, no consent) collapses the slot in one step: label and
 * box go together.
 */
export function AdSlotView({ fill }: AdSlotViewProps): JSX.Element | null {
  const [phase, setPhase] = useState<AdSlotPhase>('waiting');
  // A browser without the observer asks at once, as if the slot were near.
  const [isNear, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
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
        setPhase('collapsed');
      }
    });
  }, [isNear, status, consent, fill, getServices]);

  // Without the page's ad services (outside the site's layout) nothing could fill the slot.
  if (phase === 'collapsed' || getServices === null) {
    return null;
  }
  return (
    <div
      data-ad-placement={fill.placementKey}
      data-ad-provider={fill.provider}
      data-ad-state={phase}
      style={adSlotStyle(fill.sizes)}
      className={cn('flex-col items-center gap-1.5 py-1', adSlotDeviceClass(fill.devices))}
    >
      <span className="label-mono-xs text-mute">Advertisement</span>
      <div ref={boxRef} data-testid="ad-box" className={AD_BOX_CLASS} />
    </div>
  );
}
