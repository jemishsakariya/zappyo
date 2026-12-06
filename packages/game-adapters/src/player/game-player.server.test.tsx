import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { PRODUCTION, SAMPLE_GAME } from '../adapters/adapter.test-helpers.js';
import { GamePlayer } from './game-player.js';

describe('GamePlayer on the server', () => {
  it('renders the idle screen without a browser, and never an iframe', () => {
    const html = renderToString(<GamePlayer game={SAMPLE_GAME} hosting={PRODUCTION} />);
    expect(html).toContain('aria-label="Play Car Racing"');
    expect(html).toContain('Desktop, tablet and phone');
    expect(html).not.toContain('<iframe');
  });
});
