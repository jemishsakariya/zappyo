import type { GameBadge as GameBadgeValue } from '@zappyo/validation';
import { Badge, type BadgeKind } from '@zappyo/ui';
import type { JSX } from 'react';

const BADGE_KINDS: Record<GameBadgeValue, BadgeKind> = { NEW: 'new', HOT: 'hot', TOP: 'top' };

export type GameBadgeProps = {
  badge: GameBadgeValue | null;
  size?: 'md' | 'lg';
  /** Where it sits: 8px from the corner on tiles and cards, 10px on hero side tiles. */
  className: string;
};

/** The one badge the API gave a game, in the top-left corner of its artwork; nothing when it gave none. */
export function GameBadge({ badge, size = 'md', className }: GameBadgeProps): JSX.Element | null {
  if (badge === null) {
    return null;
  }
  return <Badge kind={BADGE_KINDS[badge]} size={size} className={className} />;
}
