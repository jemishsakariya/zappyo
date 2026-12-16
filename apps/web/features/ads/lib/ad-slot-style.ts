/*
 * The slot's reserved size and devices as CSS (decision 0027 point 6, amending FE-0024): the sizes go in
 * the `style` attribute as variables, and breakpoint classes hide the slot on a device the placement does
 * not target. The server HTML is then the same on every device and nothing moves when the page loads.
 * Phones are below the `tablet` breakpoint (640px); desktops and tablets use the desktop size.
 */
import type { CSSProperties } from 'react';

import type { AdDevice, PublicAdPlacement } from '@zappyo/validation';

/** The four size variables the box classes read. */
export type AdSlotStyle = CSSProperties & {
  '--ad-w': string;
  '--ad-h': string;
  '--ad-w-phone': string;
  '--ad-h-phone': string;
};

/** The size variables of a placement. */
export function adSlotStyle(sizes: PublicAdPlacement['sizes']): AdSlotStyle {
  return {
    '--ad-w': `${String(sizes.desktop.width)}px`,
    '--ad-h': `${String(sizes.desktop.height)}px`,
    '--ad-w-phone': `${String(sizes.phone.width)}px`,
    '--ad-h-phone': `${String(sizes.phone.height)}px`,
  };
}

/**
 * The box: as wide as its column up to the placement's width, and exactly its height, for the device.
 * Whole class names, so Tailwind finds them.
 */
export const AD_BOX_CLASS =
  'relative w-full max-w-(--ad-w-phone) h-(--ad-h-phone) overflow-hidden tablet:max-w-(--ad-w) tablet:h-(--ad-h)';

/** The display classes that show the slot only on the placement's devices. */
export function adSlotDeviceClass(devices: readonly AdDevice[]): string {
  const onDesktop = devices.includes('DESKTOP');
  const onPhone = devices.includes('PHONE');
  if (onDesktop && onPhone) {
    return 'flex';
  }
  if (onDesktop) {
    return 'hidden tablet:flex';
  }
  return 'flex tablet:hidden';
}
