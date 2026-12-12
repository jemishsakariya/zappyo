import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { attributeOf } from '@/test/dom-text';

import { RowActionsMenu } from './row-actions-menu';

// A stand-in for Next's link that marks itself, to tell a client-side route change from a plain link.
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement('a', { href, 'data-client-route': '', ...rest }, children),
}));

describe('RowActionsMenu', () => {
  it('opens a link action by a route change, and a full-page-load action by a plain link', async () => {
    const user = userEvent.setup();
    render(
      <RowActionsMenu
        rowLabel="Version 1"
        actions={[
          { label: 'Open', href: '/games/g1/builds/b1' },
          { label: 'Preview', href: '/games/g1/builds/b1/preview', fullPageLoad: true },
        ]}
        onRun={() => undefined}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Actions for Version 1' }));

    const open = await screen.findByRole('menuitem', { name: 'Open' });
    const preview = screen.getByRole('menuitem', { name: 'Preview' });
    expect(attributeOf(open, 'href')).toBe('/games/g1/builds/b1');
    expect(attributeOf(open, 'data-client-route')).toBe('');
    expect(attributeOf(preview, 'href')).toBe('/games/g1/builds/b1/preview');
    expect(attributeOf(preview, 'data-client-route')).toBeNull();
  });
});
