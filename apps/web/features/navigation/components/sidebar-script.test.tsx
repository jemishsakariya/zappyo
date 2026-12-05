import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SIDEBAR_STORAGE_KEY } from '../lib/sidebar-storage';
import { SidebarScript } from './sidebar-script';

describe('SidebarScript', () => {
  it('reads the key the toggle writes, accepts only open and rail, and carries the nonce', () => {
    const html = renderToStaticMarkup(<SidebarScript nonce="abc" />);
    expect(html).toContain(`localStorage.getItem("${SIDEBAR_STORAGE_KEY}")`);
    expect(html).toContain(`s==='open'||s==='rail'`);
    expect(html).toContain('dataset.sidebar=s');
    expect(html).toContain('nonce="abc"');
  });
});
