/**
 * Google's `adsbygoogle` command queue, shared by AdSense display and H5 Games Ads (the same tag). Before
 * Google's script loads it is an array; the script replaces it with an object that has its own `push`. We
 * only ever push to whichever is there, and never replace Google's object.
 */

/** The page-level settings and the command queue of Google's ad tag. */
export interface AdsbygoogleQueue {
  /** Pushes one command: `{}` fills the next `<ins class="adsbygoogle">`; H5 pushes its break options. */
  readonly push: (command: object) => void;
  /**
   * Asks for non-personalised ads (`requestNonPersonalizedAds = 1`) or not (`0`) from the next request on:
   * https://support.google.com/adsense/answer/7670312 ("Ads personalization settings in Google's publisher
   * ad tags").
   */
  readonly setNonPersonalised: (isNonPersonalised: boolean) => void;
}

/** True for an object with its own `push` method (the array, or Google's replacement). */
function hasPush(value: unknown): value is { push: (...items: unknown[]) => unknown } {
  return (
    typeof value === 'object' && value !== null && typeof Reflect.get(value, 'push') === 'function'
  );
}

/** The window's queue, created as an empty array when the page has none yet. */
export function adsbygoogleQueueOf(view: Window): AdsbygoogleQueue {
  function queue(): { push: (...items: unknown[]) => unknown } {
    const existing: unknown = Reflect.get(view, 'adsbygoogle');
    if (hasPush(existing)) {
      return existing;
    }
    const created: unknown[] = [];
    Reflect.set(view, 'adsbygoogle', created);
    return created;
  }
  return {
    push: (command) => {
      queue().push(command);
    },
    setNonPersonalised: (isNonPersonalised) => {
      Reflect.set(queue(), 'requestNonPersonalizedAds', isNonPersonalised ? 1 : 0);
    },
  };
}
