/*
 * A consent tool behind one small interface (ads-and-consent.md section 6). The `STUB` tool is built
 * now; the Google-certified tool the owner chooses becomes one more adapter (P5-FE-06, blocked).
 */
import type { ConsentTool } from '@zappyo/validation';

import type { ConsentToolReading } from './consent-signals';

/** One consent tool, as the website uses it. No method throws. */
export interface ConsentToolAdapter {
  readonly tool: Exclude<ConsentTool, 'NONE'>;
  /** The visitor's current answer. */
  read(): ConsentToolReading;
  /** Shows the tool again, for the footer's "Cookie settings". */
  open(): void;
  /** Calls the listener after every change of the answer. Returns the function that stops it. */
  subscribe(listener: (reading: ConsentToolReading) => void): () => void;
}
