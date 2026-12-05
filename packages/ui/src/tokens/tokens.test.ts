/**
 * Guards for the colour tokens: tokens.css must hold exactly the values of the design system's table
 * (kyp/frontend/ui-ux-design-system.md 3.1), and every documented text pair must pass WCAG AA in both
 * themes (FE-0008, FE-0009).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { contrastRatio, parseOklch, WHITE, type Oklch } from './contrast.test-helpers.js';

const TOKENS_CSS = readFileSync(path.join(import.meta.dirname, 'tokens.css'), 'utf8');
const DESIGN_SYSTEM = readFileSync(
  path.join(import.meta.dirname, '../../../../kyp/frontend/ui-ux-design-system.md'),
  'utf8',
);
const AA = 4.5;

/** The `--name: value;` pairs of the first CSS block whose selector list starts with `selector`. */
function cssBlock(selector: string): Map<string, string> {
  const start = TOKENS_CSS.indexOf(`${selector}`);
  const open = TOKENS_CSS.indexOf('{', start);
  const close = TOKENS_CSS.indexOf('}', open);
  if (start === -1 || open === -1 || close === -1) {
    throw new Error(`No block for ${selector}`);
  }
  const block = TOKENS_CSS.slice(open + 1, close);
  return new Map(
    [...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name = '', value = '']) => [
      name,
      value.trim(),
    ]),
  );
}

/** oklch numbers compared as numbers, so `0.70` in the doc equals `0.7` in CSS. */
function sameColour(first: string, second: string): boolean {
  const a = parseOklch(first);
  const b = parseOklch(second);
  return a.lightness === b.lightness && a.chroma === b.chroma && a.hue === b.hue;
}

/** Rows of the base token table: token → { dark, light }. "same" in the light column repeats dark. */
function documentedTokens(): Map<string, { dark: string; light: string }> {
  const section = DESIGN_SYSTEM.slice(
    DESIGN_SYSTEM.indexOf('### 3.1 Base tokens'),
    DESIGN_SYSTEM.indexOf('### 3.2'),
  );
  const rows = new Map<string, { dark: string; light: string }>();
  for (const match of section.matchAll(
    /^\| `(--\w+)` \| [^|]+ \| `(oklch\([^)]+\))`[^|]* \| (?:`(oklch\([^)]+\))`|same) \|$/gm,
  )) {
    const [, name = '', dark = '', light] = match;
    rows.set(name, { dark, light: light ?? dark });
  }
  return rows;
}

const dark = cssBlock(':root,\n[data-theme=');
const light = cssBlock("[data-theme='light'] {");

function token(theme: Map<string, string>, name: string): Oklch {
  const value = theme.get(name);
  if (value === undefined) {
    throw new Error(`Missing token ${name}`);
  }
  return parseOklch(value);
}

describe('colour tokens match the design system', () => {
  const documented = documentedTokens();

  it('reads every base token from the design system table', () => {
    expect([...documented.keys()].sort()).toEqual(
      [
        '--acc',
        '--acc2',
        '--acc3',
        '--accFill',
        '--accHi',
        '--bg',
        '--danger',
        '--info',
        '--success',
        '--warning',
        '--ink',
        '--line',
        '--mute',
        '--onWarm',
        '--surf',
        '--surf2',
      ].sort(),
    );
  });

  it.each([...documentedTokens()])(
    '%s has the documented dark and light values',
    (name, values) => {
      expect(sameColour(dark.get(name) ?? '', values.dark)).toBe(true);
      expect(sameColour(light.get(name) ?? '', values.light)).toBe(true);
    },
  );
});

describe('contrast passes WCAG AA', () => {
  const pairs: Array<[string, string, string]> = [
    ['--ink', '--bg', 'main text on the page'],
    ['--ink', '--surf', 'main text on a surface'],
    ['--mute', '--bg', 'secondary text on the page'],
    ['--mute', '--surf', 'secondary text on a surface'],
    ['--mute', '--surf2', 'secondary text on a raised surface'],
    ['--acc', '--bg', 'link on the page'],
    ['--acc', '--surf', 'link on a surface'],
    ['--acc', '--surf2', 'accent mark on a raised surface'],
    ['--bg', '--ink', 'Solid button'],
    ['--onWarm', '--acc2', 'Play button'],
    ['--onWarm', '--acc3', 'TOP badge'],
    ['--danger', '--bg', 'error message on the page'],
    ['--danger', '--surf', 'error message on a surface'],
    ['--danger', '--surf2', 'error border on a field'],
    ['--bg', '--danger', 'danger button and solid danger badge'],
    ['--info', '--bg', 'info status on the page'],
    ['--info', '--surf', 'info status on a surface'],
    ['--info', '--surf2', 'info badge'],
    ['--success', '--bg', 'success status on the page'],
    ['--success', '--surf', 'success status on a surface'],
    ['--success', '--surf2', 'success badge'],
    ['--warning', '--bg', 'warning status on the page'],
    ['--warning', '--surf', 'warning status on a surface'],
    ['--warning', '--surf2', 'warning badge'],
  ];

  for (const [themeName, theme] of [
    ['dark', dark],
    ['light', light],
  ] as const) {
    it.each(pairs)(`${themeName}: %s on %s (%s)`, (text, background) => {
      expect(contrastRatio(token(theme, text), token(theme, background))).toBeGreaterThanOrEqual(
        AA,
      );
    });

    it(`${themeName}: white on --accFill`, () => {
      expect(contrastRatio(WHITE, token(theme, '--accFill'))).toBeGreaterThanOrEqual(AA);
    });
  }

  it('reproduces the ratios recorded in FE-0008', () => {
    const ratio = (theme: Map<string, string>, text: string, background: string): number =>
      Math.round(contrastRatio(token(theme, text), token(theme, background)) * 10) / 10;
    expect(ratio(dark, '--ink', '--bg')).toBe(17.6);
    expect(ratio(light, '--mute', '--surf2')).toBe(5.1);
    expect(Math.round(contrastRatio(WHITE, token(dark, '--accFill')) * 10) / 10).toBe(5.6);
  });

  it('the NEW badge text is readable on its background', () => {
    const fixed = cssBlock(':root {');
    expect(
      contrastRatio(token(fixed, '--new-ink'), token(fixed, '--new-bg')),
    ).toBeGreaterThanOrEqual(AA);
  });

  it.each(['coral', 'blue', 'violet', 'green'])('the %s accent passes in both themes', (accent) => {
    const darkAccent = cssBlock(`[data-accent='${accent}'] {`);
    const lightAccent = cssBlock(`[data-theme='light'][data-accent='${accent}'] {`);
    for (const background of ['--bg', '--surf', '--surf2']) {
      expect(
        contrastRatio(token(darkAccent, '--acc'), token(dark, background)),
      ).toBeGreaterThanOrEqual(AA);
      expect(
        contrastRatio(token(lightAccent, '--acc'), token(light, background)),
      ).toBeGreaterThanOrEqual(AA);
      expect(
        contrastRatio(token(lightAccent, '--accHi'), token(light, background)),
      ).toBeGreaterThanOrEqual(AA);
    }
    expect(contrastRatio(WHITE, token(darkAccent, '--accFill'))).toBeGreaterThanOrEqual(AA);
  });
});
