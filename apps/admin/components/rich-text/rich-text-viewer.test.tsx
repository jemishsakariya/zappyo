import { render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { PanelConfigProvider } from '@/components/providers/panel-config';
import { TEST_PANEL_CONFIG } from '@/test/admin-users-samples';

import { RichTextViewer } from './rich-text-viewer';

const IMAGE = 'https://assets.example.test/media/2026/12/red.webp';

function view(html: string): HTMLElement {
  const { container } = render(
    <PanelConfigProvider config={TEST_PANEL_CONFIG}>
      <RichTextViewer html={html} className="max-w-prose" />
    </PanelConfigProvider>,
  );
  const holder = container.firstElementChild;
  if (!(holder instanceof HTMLElement)) {
    throw new Error('Nothing rendered.');
  }
  return holder;
}

describe('RichTextViewer', () => {
  it('shows allowed rich text in the styled block', () => {
    const holder = view(
      `<h2>Rules</h2><p>Jump <strong>high</strong>.</p><img src="${IMAGE}" alt="Red" width="640" height="360">`,
    );
    expect(holder.className).toBe('rich-text max-w-prose');
    expect(holder.innerHTML).toBe(
      `<h2>Rules</h2><p>Jump <strong>high</strong>.</p><img src="${IMAGE}" alt="Red" width="640" height="360">`,
    );
  });

  it('escapes attacks even when the stored HTML holds them', () => {
    const holder = view(
      '<p onclick="alert(1)">Hi<script>alert(2)</script></p><img src="x" onerror="alert(3)">' +
        '<a href="javascript:alert(4)">bad</a><a href="https://example.com" target="_blank">good</a>' +
        '<iframe src="https://evil.test"></iframe><svg><script>alert(5)</script></svg>' +
        '<form><input name="password"></form><style>body{display:none}</style>',
    );
    expect(holder.innerHTML).toBe(
      '<p>Hi</p><a>bad</a><a href="https://example.com/" rel="noopener noreferrer">good</a>',
    );
    expect(holder.querySelector('script, iframe, img, svg, form, input, style')).toBeNull();
  });

  it('renders nothing on the server, where it cannot clean the HTML', () => {
    const html = renderToString(
      <PanelConfigProvider config={TEST_PANEL_CONFIG}>
        <RichTextViewer html="<p>Server</p>" />
      </PanelConfigProvider>,
    );
    expect(html).toBe('<div class="rich-text"></div>');
  });
});
