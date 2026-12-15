import type { JSX } from 'react';

import { getConfig } from '@/lib/config';

import { placementOf } from '../lib/placements';
import { AdSlotBox } from './ad-slot-box';

export type AdSlotProps = {
  /** The placement's name, such as `game_below_player`. */
  placement: string;
};

/**
 * The one way a page shows an ad (kyp/frontend/ads-and-consent.md section 3). Until real ads come in
 * Phase 5 it draws the development placeholder when `WEB_SHOW_AD_PLACEHOLDERS` is on, and nothing at all
 * otherwise (no box, no label, no space) — as for a placement it does not know. Server only: it reads the
 * configuration.
 */
export function AdSlot({ placement }: AdSlotProps): JSX.Element | null {
  const known = placementOf(placement);
  if (known === null || !getConfig().adPlaceholders) {
    return null;
  }
  return <AdSlotBox placement={known} />;
}
