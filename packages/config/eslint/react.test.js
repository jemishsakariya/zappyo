import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { findColorProblem } from './design-tokens-rule.js';
import { zappyoEslintConfig } from './index.js';

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

/**
 * Lint React code as a file of a Next.js app and return the rule ids that fired.
 * @param {string} code
 * @param {string} [fileName]
 */
async function ruleIds(code, fileName = 'component.tsx') {
  const eslint = new ESLint({
    cwd: fixturesDir,
    overrideConfigFile: true,
    overrideConfig: zappyoEslintConfig({
      kind: 'browser-app',
      tsconfigRootDir: fixturesDir,
      react: 'next',
    }),
  });
  const [result] = await eslint.lintText(code, { filePath: path.join(fixturesDir, fileName) });
  const messages = result?.messages ?? [];
  // A message without a rule is a parse error (a file name the fixtures' tsconfig does not hold), which
  // would make "not.toContain" pass for nothing.
  const fatal = messages.find((message) => message.ruleId === null);
  if (fatal !== undefined) {
    throw new Error(`${fileName} could not be linted: ${fatal.message}`);
  }
  return messages.map((message) => message.ruleId);
}

describe('React lint rules', () => {
  it('passes a clean component', async () => {
    const ids = await ruleIds(
      'export function Box(): React.JSX.Element {\n  return <div className="bg-surf text-mute" />;\n}\n',
    );
    expect(ids).toEqual([]);
  });

  it('refuses a raw colour in a class name, a style value or a template', async () => {
    for (const code of [
      'export const a = <div className="bg-[#6214b7]" />;\n',
      "export const b = <div style={{ color: 'oklch(0.5 0.2 300)' }} />;\n",
      'export const c = `rgb(1 2 3)`;\n',
    ]) {
      expect(await ruleIds(code)).toContain('zappyo/no-raw-colors');
    }
  });

  it('refuses a default Tailwind palette class', async () => {
    expect(
      await ruleIds('export const a = <div className="p-4 hover:bg-purple-500" />;\n'),
    ).toContain('zappyo/no-raw-colors');
  });

  it('refuses dangerouslySetInnerHTML outside the allowed files, and allows it in them', async () => {
    const code = "export const a = <script dangerouslySetInnerHTML={{ __html: 'x' }} />;\n";
    expect(await ruleIds(code)).toContain('no-restricted-syntax');
    expect(await ruleIds(code, 'theme-script.tsx')).not.toContain('no-restricted-syntax');
    expect(await ruleIds(code, 'sidebar-script.tsx')).not.toContain('no-restricted-syntax');
    expect(await ruleIds(code, 'rich-text-viewer.tsx')).not.toContain('no-restricted-syntax');
  });

  it('still refuses an enum in a React file', async () => {
    expect(await ruleIds('export enum Mode { A }\n')).toContain('no-restricted-syntax');
  });

  it('refuses console.log', async () => {
    expect(await ruleIds("console.log('x');\nexport {};\n")).toContain('no-console');
  });

  it('refuses a deep import into another feature', async () => {
    expect(await ruleIds("export { x } from '@/features/theme/lib/theme-storage';\n")).toContain(
      'no-restricted-imports',
    );
    expect(await ruleIds("export { x } from '@/features/theme';\n")).not.toContain(
      'no-restricted-imports',
    );
  });

  it('applies the hooks and accessibility rules', async () => {
    expect(
      await ruleIds(
        "import { useState } from 'react';\nexport function A(x: boolean): null {\n  if (x) { useState(0); }\n  return null;\n}\n",
      ),
    ).toContain('react-hooks/rules-of-hooks');
    expect(await ruleIds('export const a = <img src="/a.png" />;\n')).toContain(
      'jsx-a11y/alt-text',
    );
  });

  it('knows the shared controls inside a label, and still refuses a label without one', async () => {
    const rule = 'jsx-a11y/label-has-associated-control';
    expect(await ruleIds('export const a = <label>Name</label>;\n')).toContain(rule);
    expect(
      await ruleIds(
        "import { Checkbox } from '@zappyo/ui';\nexport const a = (\n  <label>\n    <Checkbox /> Name\n  </label>\n);\n",
      ),
    ).not.toContain(rule);
  });
});

describe('findColorProblem', () => {
  it.each(['#fff', 'bg-[#FFAA00]', 'oklch(0.5 0.1 20)', 'rgba(0,0,0,.5)', 'text-slate-200'])(
    'finds %s',
    (text) => {
      expect(findColorProblem(text)).not.toBeNull();
    },
  );

  it.each(['#main', 'bg-surf', 'text-white', 'text-acc-hi', 'items-center', 'h-10 w-[232px]'])(
    'leaves %s alone',
    (text) => {
      expect(findColorProblem(text)).toBeNull();
    },
  );
});
