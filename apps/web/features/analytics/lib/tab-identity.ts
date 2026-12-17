/**
 * The visitor's per-tab id and the privacy signals that withhold it (decision 0030 section 3). The id is a
 * random value made when the page starts and kept in this tab's memory only: never in a cookie, never in
 * local or session storage. A reload or a new tab makes a new one. Under Do Not Track or Global Privacy
 * Control there is no id: the events still count, not as a visitor.
 */

/** What the browser says about tracking. */
export interface PrivacySignals {
  /** `navigator.doNotTrack` (or the old `window.doNotTrack`): `'1'` when the visitor asked. */
  readonly doNotTrack: string | null;
  /** `navigator.globalPrivacyControl`: `true` when the visitor asked. */
  readonly globalPrivacyControl: boolean;
}

/** Reads a property a browser may or may not have, without trusting its type. */
function propertyOf(target: object, name: string): unknown {
  return Reflect.get(target, name);
}

/** The privacy signals of this browser. Browsers that do not know a signal give none. */
export function readPrivacySignals(
  browserNavigator: Navigator,
  browserWindow: Window,
): PrivacySignals {
  const doNotTrack =
    propertyOf(browserNavigator, 'doNotTrack') ?? propertyOf(browserWindow, 'doNotTrack');
  return {
    doNotTrack: typeof doNotTrack === 'string' ? doNotTrack : null,
    globalPrivacyControl: propertyOf(browserNavigator, 'globalPrivacyControl') === true,
  };
}

/** Whether the visitor asked not to be followed: Do Not Track on, or Global Privacy Control. */
export function refusesTracking(signals: PrivacySignals): boolean {
  return signals.doNotTrack === '1' || signals.doNotTrack === 'yes' || signals.globalPrivacyControl;
}

/** The id's length in random bytes: 16 bytes are 22 URL-safe characters (`AnalyticsTabIdSchema`). */
const TAB_ID_BYTES = 16;

/**
 * A new random tab id: 22 URL-safe characters. `crypto.getRandomValues` works on plain `http` pages too,
 * where `crypto.randomUUID` does not.
 */
export function newTabId(
  randomValues: (bytes: Uint8Array) => Uint8Array = (bytes) => crypto.getRandomValues(bytes),
): string {
  const bytes = randomValues(new Uint8Array(TAB_ID_BYTES));
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The tab id for this page, or `null` when the visitor refuses tracking. */
export function tabIdFor(signals: PrivacySignals, makeId: () => string = newTabId): string | null {
  return refusesTracking(signals) ? null : makeId();
}
