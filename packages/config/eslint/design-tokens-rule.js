/**
 * `zappyo/no-raw-colors`: app code uses design tokens only (kyp/frontend/ui-ux-design-system.md, 3.5).
 * Reports, in any string or template text:
 * - a raw colour value: `#fff`, `#6214b7`, `rgb(…)`, `oklch(…)` and the other CSS colour functions;
 * - a default Tailwind palette class: `bg-purple-500`, `text-slate-200`, `border-red-50`.
 * The token files themselves (`**\/tokens/**`) and tests are left out in the config.
 */

const RAW_COLOR =
  /(?:^|[^\w&/-])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(/i;

const PALETTE = [
  'slate',
  'gray',
  'zinc',
  'neutral',
  'stone',
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink',
  'rose',
];
const PALETTE_CLASS = new RegExp(
  `(?:^|[\\s:"'\`])(?:[a-z]+-)*(?:bg|text|border|ring|fill|stroke|from|via|to|outline|shadow|accent|caret|decoration|divide|placeholder)-(?:${PALETTE.join('|')})-\\d{2,3}\\b`,
);

/** @param {string} text */
export function findColorProblem(text) {
  if (RAW_COLOR.test(text)) {
    return 'Use a design token instead of a raw colour value (ui-ux-design-system.md 3.5).';
  }
  if (PALETTE_CLASS.test(text)) {
    return 'Use a token class (bg-surf, text-mute, …) instead of a default Tailwind palette colour.';
  }
  return null;
}

/** @type {import('eslint').Rule.RuleModule} */
const noRawColors = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow raw colour values and default palette classes in app code.' },
    schema: [],
  },
  create(context) {
    /** @param {import('estree').Node} node @param {string} text */
    const check = (node, text) => {
      const message = findColorProblem(text);
      if (message !== null) {
        context.report({ node, message });
      }
    };
    return {
      Literal(node) {
        if (typeof node.value === 'string') {
          check(node, node.value);
        }
      },
      TemplateElement(node) {
        check(node, node.value.raw);
      },
      /** @param {any} node JSX text between tags. */
      JSXText(node) {
        check(node, node.value);
      },
    };
  },
};

export const zappyoPlugin = { rules: { 'no-raw-colors': noRawColors } };
