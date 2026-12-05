import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { THEME_STORAGE_KEY } from '../lib/theme-storage';
import { ThemeScript } from './theme-script';

describe('ThemeScript', () => {
  it('reads the same key the toggle writes and only accepts the two themes', () => {
    const html = renderToStaticMarkup(<ThemeScript nonce="abc" />);
    expect(html).toContain(`localStorage.getItem("${THEME_STORAGE_KEY}")`);
    expect(html).toContain(`t==='light'||t==='dark'`);
    expect(html).toContain('nonce="abc"');
  });
});
