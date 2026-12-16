import { ViewportSchema, type GameReportReason, type PublicGame } from '@zappyo/validation';

/** What a report names about the game: the page's slug, its title for the dialog, and the build played. */
export type ReportedGame = {
  readonly slug: string;
  readonly title: string;
  /** The active build the visitor played; `null` for a game on another site. */
  readonly buildId: string | null;
};

/** The words the dialog shows for each reason (spec section 14); it lists them in the contract's order. */
export const REPORT_REASON_LABELS: Readonly<Record<GameReportReason, string>> = {
  NOT_LOADING: 'Game not loading',
  BROKEN_CONTROLS: 'Broken controls',
  INAPPROPRIATE: 'Inappropriate content',
  COPYRIGHT: 'Copyright concern',
  MISLEADING: 'Misleading content',
  ADVERTISING: 'Advertising concern',
  OTHER: 'Other',
};

/** The game as a report names it. */
export function reportedGameOf(game: PublicGame): ReportedGame {
  return {
    slug: game.slug,
    title: game.title,
    buildId: game.play.integrationMethod === 'EXTERNAL_URL' ? null : game.play.buildId,
  };
}

/** Where the visitor was: the page address without its query or fragment, and the window size. */
export type ReportPageFacts = {
  pageUrl?: string;
  viewport?: string;
};

/**
 * The page facts a report carries, read from the browser. The query and fragment are left out (they never
 * matter for a report and could hold something personal); a window size the contract refuses is left out.
 */
export function reportPageFacts(
  location: Pick<Location, 'origin' | 'pathname'>,
  size: {
    width: number;
    height: number;
  },
): ReportPageFacts {
  const viewport = `${String(Math.round(size.width))}x${String(Math.round(size.height))}`;
  return {
    pageUrl: `${location.origin}${location.pathname}`,
    ...(ViewportSchema.safeParse(viewport).success ? { viewport } : {}),
  };
}
