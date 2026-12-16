/**
 * Reporting a problem with a game (P6-FE-08): the dialog, the provider that lets the game page's parts
 * open it, and the "Report a problem" button. Client components only, so the player may import them.
 */
export { ReportGameDialog, type ReportGameDialogProps } from './components/report-game-dialog';
export {
  GAME_NOT_REPORTABLE_MESSAGE,
  ReportGameForm,
  type ReportGameFormProps,
} from './components/report-game-form';
export {
  REPORT_SENT_MESSAGE,
  ReportGameProvider,
  useReportGame,
  type ReportGameControl,
  type ReportGameProviderProps,
} from './components/report-game-provider';
export { ReportProblemButton } from './components/report-problem-button';
export {
  REPORT_REASON_LABELS,
  reportedGameOf,
  reportPageFacts,
  type ReportedGame,
  type ReportPageFacts,
} from './lib/report-details';
