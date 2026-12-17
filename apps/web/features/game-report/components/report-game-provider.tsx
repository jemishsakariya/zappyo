'use client';

import type { GameReportReason } from '@zappyo/validation';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from 'react';

import dynamic from 'next/dynamic';

import { useToast } from '@zappyo/ui';

import type { ReportedGame } from '../lib/report-details';

/**
 * The dialog and its form (with the form library and the bot check) load the first time a visitor opens
 * it, not with the game page (kyp/frontend/performance.md section 5, P8-FE-02).
 */
const ReportGameDialog = dynamic(() =>
  import('./report-game-dialog').then((dialogModule) => dialogModule.ReportGameDialog),
);

/** The toast that confirms a report (ui-ux-design-system.md section 8). */
export const REPORT_SENT_MESSAGE = 'Report sent. Thank you.';

/** What the game page's parts use to open the report dialog. */
export type ReportGameControl = {
  /** Opens the dialog, with `reason` chosen when given (the player's screens give `NOT_LOADING`). */
  openReport: (reason?: GameReportReason) => void;
};

const ReportGameContext = createContext<ReportGameControl | null>(null);

export type ReportGameProviderProps = {
  game: ReportedGame;
  botCheckSiteKey: string;
  children: ReactNode;
};

/** The dialog is open, starting with this reason (`null` for none). Its form is new on every opening. */
type Opening = { reason: GameReportReason | null };

/**
 * Holds the game page's one report dialog, so "Report a problem" under the game and on the player's
 * problem screens open the same dialog (P6-FE-08). Focus goes back to the button that opened it.
 */
export function ReportGameProvider({
  game,
  botCheckSiteKey,
  children,
}: ReportGameProviderProps): JSX.Element {
  const { showToast } = useToast();
  const [opening, setOpening] = useState<Opening | null>(null);
  // Mounted from the first opening on, so closing animates and returns focus.
  const [wasOpened, setWasOpened] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  const openReport = useCallback((reason?: GameReportReason): void => {
    const focused = document.activeElement;
    opener.current = focused instanceof HTMLElement ? focused : null;
    setOpening({ reason: reason ?? null });
    setWasOpened(true);
  }, []);
  const control = useMemo(() => ({ openReport }), [openReport]);

  return (
    <ReportGameContext value={control}>
      {children}
      {wasOpened ? (
        <ReportGameDialog
          game={game}
          isOpen={opening !== null}
          onOpenChange={(isOpen) => {
            if (!isOpen) {
              setOpening(null);
            }
          }}
          initialReason={opening?.reason ?? null}
          botCheckSiteKey={botCheckSiteKey}
          onSent={() => {
            setOpening(null);
            showToast(REPORT_SENT_MESSAGE);
          }}
          onCloseAutoFocus={(event) => {
            const target = opener.current;
            if (target?.isConnected === true) {
              event.preventDefault();
              target.focus();
            }
          }}
        />
      ) : null}
    </ReportGameContext>
  );
}

/** The report dialog of the game page; `null` outside `ReportGameProvider` (no report action then). */
export function useReportGame(): ReportGameControl | null {
  return useContext(ReportGameContext);
}
