/**
 * Import-boundary rules from kyp/folder-structure.md, "Who may import what".
 * Each workspace kind gets one `no-restricted-imports` option object.
 */

const APP_PACKAGES = ['@zappyo/web', '@zappyo/admin', '@zappyo/api', '@zappyo/worker'];

/** @param {string} name @param {string} message */
const path = (name, message) => ({ name, message });

/** Rules that apply to every workspace. */
function commonRules() {
  return {
    paths: APP_PACKAGES.map((name) =>
      path(
        name,
        'Apps are never imported. Move shared code to a package (folder-structure rules 1 and 2).',
      ),
    ),
    patterns: [
      {
        group: ['@zappyo/*/src', '@zappyo/*/src/**', '@zappyo/*/dist', '@zappyo/*/dist/**'],
        message:
          'Import a package by its name only, never a path inside it (folder-structure rule 6).',
      },
      {
        group: ['../../../*'],
        message: 'Use the package name or the app alias instead of climbing three folders up.',
      },
      {
        group: ['@aws-sdk/*'],
        message:
          'Only packages/storage talks to S3 storage (folder-structure rule 5, decision 0004).',
      },
      {
        group: ['@prisma/*', 'prisma', 'prisma/*'],
        message: 'Only packages/database imports Prisma (folder-structure rule 5).',
      },
      {
        group: ['@sentry/*'],
        message:
          'Only packages/monitoring talks to Sentry, so every report is scrubbed (folder-structure rule 5, BE-0040).',
      },
    ],
  };
}

/**
 * @param {import('./index.js').WorkspaceKind} kind
 * @returns {{ paths: Array<{ name: string, message: string }>, patterns: Array<{ group: string[], message: string }> }}
 */
export function buildRestrictedImports(kind) {
  const rules = commonRules();

  if (kind === 'storage-package') {
    rules.patterns = rules.patterns.filter((pattern) => !pattern.group.includes('@aws-sdk/*'));
  }
  if (kind === 'monitoring-package') {
    rules.patterns = rules.patterns.filter((pattern) => !pattern.group.includes('@sentry/*'));
  }
  if (kind === 'database-package') {
    rules.patterns = rules.patterns.filter((pattern) => !pattern.group.includes('@prisma/*'));
  }
  if (kind === 'browser-app') {
    rules.patterns.push({
      group: ['@/features/*/**'],
      message:
        "Import another feature only through its index.ts: '@/features/<name>' (frontend/folder-structure.md).",
    });
    rules.paths.push(
      path(
        '@zappyo/database',
        'Browser apps get data only through the API (folder-structure rule 3).',
      ),
      path(
        '@zappyo/storage',
        'Browser apps get files only through the API (folder-structure rule 3).',
      ),
    );
  }
  if (kind === 'bottom-package' || kind === 'monitoring-package') {
    rules.patterns.push({
      // Tooling config (@zappyo/config) is allowed: the rule is about code that ships.
      group: ['@zappyo/*', '!@zappyo/config', '!@zappyo/config/*'],
      message:
        'validation, utilities, upload-client, game-sdk and monitoring import nothing from our other packages (folder-structure rule 4).',
    });
  }
  return rules;
}
