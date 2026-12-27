/**
 * The root layout's own elements. Browser extensions add attributes to `<body>` before React starts, so
 * React must not report them as a hydration error; only development builds report one, which is why the
 * browser tests (a production build) cannot see it.
 */
import { Children, isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import RootLayout from './layout';

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/lib/fonts', () => ({
  bricolage: { variable: 'bricolage' },
  jetbrainsMono: { variable: 'jetbrains' },
}));
vi.mock('@/lib/env', () => ({ getEnv: () => ({ monitoring: null }) }));

/** The props of one element (`html`, `body`) of the layout's tree. */
function propsOf(tree: ReactNode, type: string): Record<string, unknown> | undefined {
  for (const node of Children.toArray(tree)) {
    if (isValidElement<{ children?: ReactNode }>(node)) {
      const found = node.type === type ? { ...node.props } : propsOf(node.props.children, type);
      if (found !== undefined) {
        return found;
      }
    }
  }
  return undefined;
}

describe('RootLayout', () => {
  it('lets the theme script change <html> and browser extensions change <body>', async () => {
    const tree = await RootLayout({ children: null });
    expect(propsOf(tree, 'html')?.suppressHydrationWarning).toBe(true);
    expect(propsOf(tree, 'body')?.suppressHydrationWarning).toBe(true);
  });
});
