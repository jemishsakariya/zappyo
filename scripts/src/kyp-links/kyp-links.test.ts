import { describe, expect, it } from 'vitest';

import {
  anchorsOf,
  findBrokenLinks,
  headingAnchor,
  linksOf,
  type MarkdownFile,
} from './kyp-links.js';

const EXISTING = new Set([
  'kyp/README.md',
  'kyp/security.md',
  'kyp/decisions',
  'kyp/decisions/0031-phase-8-production-rules.md',
  'apps/api/src/main.ts',
]);
const repository = { exists: (repositoryPath: string) => EXISTING.has(repositoryPath) };

function check(files: MarkdownFile[]) {
  return findBrokenLinks(files, repository);
}

describe('headingAnchor', () => {
  it('makes GitHub’s anchor: lower case, punctuation dropped, spaces made dashes', () => {
    expect(headingAnchor('9. Security review (P8-PL-09)')).toBe('9-security-review-p8-pl-09');
    expect(headingAnchor('The `deploy.sh` script')).toBe('the-deploysh-script');
    expect(headingAnchor('See [the plan](./plan.md) — now')).toBe('see-the-plan--now');
    expect(headingAnchor('snake_case and **bold**')).toBe('snake_case-and-bold');
  });
});

describe('anchorsOf', () => {
  it('numbers repeated headings and skips headings inside code blocks', () => {
    const text = ['# Title', '## Steps', '```', '## Not a heading', '```', '## Steps'].join('\n');
    expect([...anchorsOf(text)]).toEqual(['title', 'steps', 'steps-1']);
  });
});

describe('linksOf', () => {
  it('reads inline links, titles and reference definitions, but not links written as code', () => {
    const text = [
      'See [security](../security.md "the rules") and ![logo](./logo.png).',
      'Not a link: `[x](missing.md)`.',
      '[decisions]: ./decisions/',
      '```md',
      '[inside](a-fence.md)',
      '```',
    ].join('\n');
    expect(linksOf(text)).toEqual([
      { line: 1, target: '../security.md' },
      { line: 1, target: './logo.png' },
      { line: 3, target: './decisions/' },
    ]);
  });
});

describe('findBrokenLinks', () => {
  it('accepts links to files and folders of the repository, outside kyp too', () => {
    const files = [
      {
        path: 'kyp/README.md',
        text: '[s](./security.md) [d](./decisions/) [main](../apps/api/src/main.ts) [web](https://example.com/x)',
      },
      { path: 'kyp/security.md', text: '# Security' },
    ];
    expect(check(files)).toEqual([]);
  });

  it('reports a missing file and a link that leaves the repository', () => {
    const files = [
      { path: 'kyp/README.md', text: 'One [gone](./gone.md).\nTwo [out](../../x.md).' },
    ];
    expect(check(files)).toEqual([
      { file: 'kyp/README.md', line: 1, target: './gone.md', reason: 'no such file or folder' },
      {
        file: 'kyp/README.md',
        line: 2,
        target: '../../x.md',
        reason: 'leads outside the repository',
      },
    ]);
  });

  it('checks a #section against the headings of the file it names, or of the same file', () => {
    const files = [
      {
        path: 'kyp/README.md',
        text: '# Start\n[ok](./security.md#9-review) [bad](./security.md#10-later) [here](#start) [no](#end)',
      },
      { path: 'kyp/security.md', text: '# Security\n## 9. Review' },
    ];
    expect(check(files).map((broken) => `${broken.target}: ${broken.reason}`)).toEqual([
      './security.md#10-later: no heading for #10-later in kyp/security.md',
      '#end: no heading for #end in kyp/README.md',
    ]);
  });

  it('does not check sections of files that are not Markdown', () => {
    const files = [{ path: 'kyp/README.md', text: '[line](../apps/api/src/main.ts#L10)' }];
    expect(check(files)).toEqual([]);
  });
});
