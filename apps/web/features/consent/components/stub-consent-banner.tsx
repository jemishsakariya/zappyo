'use client';

import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import type { StubConsentChoice } from '../lib/stub-consent';

type StubConsentBannerProps = {
  readonly onChoose: (choice: StubConsentChoice) => void;
};

/**
 * The `STUB` consent tool's banner, for development and tests only (decision 0027 point 9): it is not a
 * Google-certified consent tool. Fixed to the bottom of the window, so it never moves the page.
 */
export function StubConsentBanner({ onChoose }: StubConsentBannerProps): JSX.Element {
  return (
    <section
      aria-labelledby="stub-consent-title"
      data-consent-banner="stub"
      className="fixed inset-x-3 bottom-3 z-70 mx-auto flex max-w-180 flex-col gap-3 rounded-lg border border-line bg-surf p-4 shadow-lg"
    >
      <h2 id="stub-consent-title" className="text-body font-bold">
        Cookies and ads (test banner)
      </h2>
      <p className="text-body-sm text-mute">
        Choose whether advertising partners may use cookies. This banner is for testing only and is
        not a certified consent tool.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="accent"
          size="sm"
          onClick={() => {
            onChoose('all');
          }}
        >
          Accept all
        </Button>
        <Button
          size="sm"
          onClick={() => {
            onChoose('non_personalised');
          }}
        >
          Non-personalised ads only
        </Button>
        <Button
          size="sm"
          onClick={() => {
            onChoose('refused');
          }}
        >
          Refuse
        </Button>
      </div>
    </section>
  );
}
