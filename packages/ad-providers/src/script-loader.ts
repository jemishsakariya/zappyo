/**
 * Loads a provider's script into a document once, however many slots ask for it. A script that fails to
 * load (an ad blocker, a network error) is `blocked` for the rest of the visit: it is not asked for again.
 */

/** How a script load ended. */
export type ScriptLoadOutcome = 'loaded' | 'blocked';

const LOADS = new WeakMap<Document, Map<string, Promise<ScriptLoadOutcome>>>();

export interface ScriptLoadOptions {
  /** Extra attributes for the `<script>` element, for example `data-adbreak-test`. */
  readonly attributes?: Readonly<Record<string, string>>;
  /** The page's CSP nonce, when it has one. */
  readonly nonce?: string;
}

/** Adds the script to the document's head the first time; later calls get the same promise. */
export function loadScriptOnce(
  document: Document,
  src: string,
  options: ScriptLoadOptions = {},
): Promise<ScriptLoadOutcome> {
  let loads = LOADS.get(document);
  if (loads === undefined) {
    loads = new Map();
    LOADS.set(document, loads);
  }
  const known = loads.get(src);
  if (known !== undefined) {
    return known;
  }
  const script = document.createElement('script');
  script.async = true;
  script.src = src;
  script.crossOrigin = 'anonymous';
  if (options.nonce !== undefined) {
    script.nonce = options.nonce;
  }
  for (const [name, value] of Object.entries(options.attributes ?? {})) {
    script.setAttribute(name, value);
  }
  const loading = new Promise<ScriptLoadOutcome>((resolve) => {
    script.addEventListener('load', () => resolve('loaded'), { once: true });
    script.addEventListener('error', () => resolve('blocked'), { once: true });
  });
  loads.set(src, loading);
  document.head.append(script);
  return loading;
}
