import { GAME_REPORT_REASONS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { REPORT_REASON_LABELS, reportPageFacts } from './report-details';

const LOCATION = { origin: 'https://zappyo.test', pathname: '/games/star-catcher' };

describe('REPORT_REASON_LABELS', () => {
  it('names every reason of the contract, in its order', () => {
    expect(Object.keys(REPORT_REASON_LABELS)).toEqual([...GAME_REPORT_REASONS]);
  });
});

describe('reportPageFacts', () => {
  it('gives the page address and the rounded window size', () => {
    expect(reportPageFacts(LOCATION, { width: 1280.4, height: 719.6 })).toEqual({
      pageUrl: 'https://zappyo.test/games/star-catcher',
      viewport: '1280x720',
    });
  });

  it('leaves out a window size the contract refuses', () => {
    expect(reportPageFacts(LOCATION, { width: 0, height: 720 })).toEqual({
      pageUrl: 'https://zappyo.test/games/star-catcher',
    });
  });
});
