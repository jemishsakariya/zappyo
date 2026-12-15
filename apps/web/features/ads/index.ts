/**
 * Ad slots (P3-FE-14): placeholders with the reserved size of each placement until Phase 5 fills them.
 * `AdSlot` reads the server configuration, so only server components import this file.
 */
export { AdSlot, type AdSlotProps } from './components/ad-slot';
export { AdSlotBox, type AdSlotBoxProps } from './components/ad-slot-box';
export {
  AD_PLACEMENTS,
  placementOf,
  sizeLabel,
  type AdPlacement,
  type AdPlacementName,
  type AdSize,
} from './lib/placements';
