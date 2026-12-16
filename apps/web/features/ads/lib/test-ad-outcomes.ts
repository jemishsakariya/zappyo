/*
 * What the `test` provider answers on this page, for browser tests (P5-FE-08, P5-FE-14): a first-party
 * cookie holding a JSON object of `TestProviderConfig` fields. Read only in test mode, which an admin turns
 * on and which only ever draws the test provider's labelled boxes.
 */
import type { z } from 'zod';

import { TestProviderConfigSchema } from '@zappyo/ad-providers';

/** The cookie the browser tests set. */
export const TEST_AD_OUTCOMES_COOKIE = 'zappyo_test_ads';

const PartialTestConfigSchema = TestProviderConfigSchema.partial();

/** Some of the test provider's answers; the rest keep their defaults. */
export type TestAdOutcomes = z.infer<typeof PartialTestConfigSchema>;

/** The outcomes in a `Cookie` header or `document.cookie`; `null` when there are none or they are bad. */
export function readTestAdOutcomes(cookieHeader: string): TestAdOutcomes | null {
  for (const part of cookieHeader.split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name !== TEST_AD_OUTCOMES_COOKIE) {
      continue;
    }
    try {
      const raw: unknown = JSON.parse(decodeURIComponent(value.join('=')));
      const parsed = PartialTestConfigSchema.safeParse(raw);
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
  return null;
}
