/**
 * Ad slots (P3-FE-14): placeholders with the reserved size of each placement until Phase 5 fills them.
 * `AdSlot` reads the server configuration, so only server components import this file. Phase 5 adds the
 * one decision function for every slot (P5-FE-03) and the provider request it leads to (P5-FE-11); the
 * slot uses them from P5-FE-04.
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
export {
  AD_SLOT_OFF_REASONS,
  decideAdSlot,
  isChildDirectedPage,
  type AdGameRules,
  type AdSlotDecision,
  type AdSlotDecisionInput,
  type AdSlotFill,
  type AdSlotOffReason,
} from './lib/ad-slot-decision';
export { displaySlotRequestOf, type DisplaySlotContext } from './lib/display-slot-request';
