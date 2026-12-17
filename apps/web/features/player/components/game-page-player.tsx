'use client';

import type { JSX } from 'react';

import { useKnownSession } from '@/features/account';
import { analyticsGameOf, usePlayerAnalytics } from '@/features/analytics';
import { useReportGame } from '@/features/game-report';
import { recordPlay } from '@/features/recently-played';
import { loadProgress, saveProgress } from '@/services/player-library.service';

import { PlayerFrame, type PlayerFrameProps } from './player-frame';

export type GamePagePlayerProps = Omit<
  PlayerFrameProps,
  'onReady' | 'onProgressSave' | 'onProgressLoad' | 'onReport' | 'events'
> & {
  /** The game's public slug: the name the recently played list and saved progress use. */
  slug: string;
  /** The game's id, which its analytics events name; `null` (an older cached answer) sends none. */
  gameId: string | null;
};

/**
 * The player of the game page. A game joins the visitor's recently played games when it reaches its ready
 * screen, not when its page opens (P3-FE-11): a visitor who only looks at a page has not played it. A
 * logged-in player with a confirmed email keeps the game's saved progress in the account (P3-FE-16,
 * BE-0023); for everyone else the player refuses saves and loads nothing, as the SDK expects. Inside the
 * page's `ReportGameProvider`, the player's problem screens open the report dialog (P6-FE-08).
 *
 * The frame is imported directly, not with `next/dynamic`: a dynamic boundary makes the server stream a
 * placeholder first and the player later, and swapping one for the other moved the page (FE-0020 update).
 * Only the game page imports this file, so the player's code is still loaded on that page alone.
 *
 * Its events are the game's analytics (P7-FE-03): this is the only player that sends them; the admin and
 * submission previews, which use the same player, send nothing.
 */
export function GamePagePlayer({ slug, gameId, ...frame }: GamePagePlayerProps): JSX.Element {
  const { onReady: onReadyForAnalytics, ...analyticsEvents } = usePlayerAnalytics(
    gameId === null ? null : analyticsGameOf(frame.game, gameId),
  );
  const session = useKnownSession();
  const report = useReportGame();
  const canSave = session.status === 'player' && session.player.isEmailVerified;
  const progress = canSave
    ? {
        onProgressSave: async (data: unknown): Promise<boolean> => {
          await saveProgress(slug, data);
          return true;
        },
        onProgressLoad: async () => (await loadProgress(slug)).data,
      }
    : {};
  return (
    <PlayerFrame
      {...frame}
      {...progress}
      {...(report === null ? {} : { onReport: report.openReport })}
      events={analyticsEvents}
      onReady={(event) => {
        recordPlay(slug);
        onReadyForAnalytics?.(event);
      }}
    />
  );
}
