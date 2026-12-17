/**
 * The server's deploy script (infrastructure/production/deploy.sh, P8-PL-06) with a stand-in `docker` on
 * the PATH: each test runs the real script and reads what it asked Docker to do, so the order of the steps,
 * the state file and the automatic rollback are checked without a server. The same script was run against
 * the real production stack by hand (kyp/plans/phase-8-production-hardening.md, P8-PL-06).
 */
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const SCRIPT = path.join(ROOT, 'infrastructure/production/deploy.sh');
// The tools the script uses (bash, flock, sed, …); the fake `docker` folder goes in front of them.
const SYSTEM_PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';

/**
 * The stand-in: logs `<ZAPPYO_IMAGE_TAG> <arguments>` for every call and answers like Docker would. The
 * FAKE_* variables make one tag's step fail.
 */
const FAKE_DOCKER = `#!/usr/bin/env bash
printf '%s %s\\n' "\${ZAPPYO_IMAGE_TAG:--}" "$*" >>"$FAKE_LOG"
has() { [[ " $1 " == *" $2 "* ]]; }
args=" $* "
if [[ "$1" == compose ]]; then
  if [[ "$args" == *" config --images "* ]]; then
    for service in web admin api worker migrate backup; do
      printf 'ghcr.io/owner/zappyo/%s:%s\\n' "$service" "$ZAPPYO_IMAGE_TAG"
    done
    exit 0
  fi
  if [[ "$args" == *" pull "* ]] && has "$FAKE_FAIL_PULL" "$ZAPPYO_IMAGE_TAG"; then exit 1; fi
  if [[ "$args" == *" run "* ]] && has "$FAKE_FAIL_MIGRATE" "$ZAPPYO_IMAGE_TAG"; then exit 1; fi
  if [[ "$args" == *" up "* ]] && has "$FAKE_FAIL_UP" "$ZAPPYO_IMAGE_TAG"; then exit 1; fi
  if [[ "$args" == *" exec "* ]] && has "$FAKE_UNREADY" "$ZAPPYO_IMAGE_TAG"; then exit 1; fi
  exit 0
fi
if [[ "$1 $2" == "image inspect" ]]; then
  tag=\${3##*:}
  if has "$FAKE_MISSING" "$tag"; then exit 1; fi
  exit 0
fi
if [[ "$1 $2" == "image ls" ]]; then
  repository=\${@: -1}
  grep -E "^$repository:" "$FAKE_IMAGES" || true
  exit 0
fi
if [[ "$1 $2" == "image rm" ]]; then
  grep -vxF "$3" "$FAKE_IMAGES" >"$FAKE_IMAGES.next" || true
  mv "$FAKE_IMAGES.next" "$FAKE_IMAGES"
  exit 0
fi
exit 0
`;

let work = '';
let releases: Record<'a' | 'b', string> = { a: '', b: '' };

beforeEach(() => {
  work = mkdtempSync(path.join(tmpdir(), 'zappyo-deploy-test-'));
  mkdirSync(path.join(work, 'bin'));
  writeFileSync(path.join(work, 'bin/docker'), FAKE_DOCKER);
  chmodSync(path.join(work, 'bin/docker'), 0o755);
  writeFileSync(path.join(work, 'staging.env'), 'ZAPPYO_DOMAIN=staging.zappyo.test\n');
  writeFileSync(path.join(work, 'images'), '');
  releases = { a: path.join(work, 'releases/a'), b: path.join(work, 'releases/b') };
  for (const release of Object.values(releases)) {
    mkdirSync(path.join(release, 'infrastructure/production'), { recursive: true });
    writeFileSync(path.join(release, 'docker-compose.prod.yml'), 'services: {}\n');
    copyFileSync(SCRIPT, path.join(release, 'infrastructure/production/deploy.sh'));
  }
});

afterEach(() => {
  rmSync(work, { recursive: true, force: true });
});

interface Run {
  status: number | null;
  output: string;
  /** Every Docker call: `<tag> <arguments>`. */
  calls: string[];
}

function deployScript(
  release: 'a' | 'b',
  args: readonly string[],
  fake: Partial<
    Record<'FAIL_PULL' | 'FAIL_MIGRATE' | 'FAIL_UP' | 'UNREADY' | 'MISSING', string>
  > = {},
  extra: Record<string, string> = {},
): Run {
  const log = path.join(work, 'docker.log');
  writeFileSync(log, '');
  const result = spawnSync(
    'bash',
    [path.join(releases[release], 'infrastructure/production/deploy.sh'), ...args],
    {
      encoding: 'utf8',
      env: {
        PATH: `${path.join(work, 'bin')}:${SYSTEM_PATH}`,
        ZAPPYO_DEPLOY_ENV_FILE: path.join(work, 'staging.env'),
        ZAPPYO_DEPLOY_STATE_DIR: path.join(work, 'state'),
        ZAPPYO_DEPLOY_WAIT_SECONDS: '5',
        ZAPPYO_DEPLOY_SETTINGS: path.join(work, 'deploy.env'),
        FAKE_LOG: log,
        FAKE_IMAGES: path.join(work, 'images'),
        FAKE_FAIL_PULL: fake.FAIL_PULL ?? '',
        FAKE_FAIL_MIGRATE: fake.FAIL_MIGRATE ?? '',
        FAKE_FAIL_UP: fake.FAIL_UP ?? '',
        FAKE_UNREADY: fake.UNREADY ?? '',
        FAKE_MISSING: fake.MISSING ?? '',
        ...extra,
      },
    },
  );
  return {
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
    calls: readFileSync(log, 'utf8').split('\n').filter(Boolean),
  };
}

function state(): Record<string, string> {
  const file = path.join(work, 'state/zappyo-staging.state');
  if (!existsSync(file)) {
    return {};
  }
  return Object.fromEntries(
    readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
  );
}

/** The calls that change what runs: pull, migrate, up. */
function steps(run: Run): string[] {
  return run.calls
    .map((call) => {
      const [tag = '', ...rest] = call.split(' ');
      const words = rest.join(' ');
      const release = /--project-directory (\S+)/.exec(words)?.[1] ?? '';
      const name = path.basename(release);
      if (words.includes(' pull ')) return `pull ${tag} ${name}`;
      if (words.includes(' run --rm -T migrate')) return `migrate ${tag} ${name}`;
      if (words.includes(' up --detach --wait')) return `up ${tag} ${name}`;
      return '';
    })
    .filter(Boolean);
}

// Each test runs the real script several times; a busy CI runner can take longer than the 5 s default.
describe('deploy.sh', { timeout: 30_000 }, () => {
  it('deploys a first release: pull, migrate, start, check readiness, and records it', () => {
    const run = deployScript('a', ['deploy', 'staging', 'aaa111']);

    expect(run.status, run.output).toBe(0);
    expect(steps(run)).toEqual(['pull aaa111 a', 'migrate aaa111 a', 'up aaa111 a']);
    const project = run.calls.find((call) => call.includes(' up '));
    expect(project).toContain('--project-name zappyo-staging');
    expect(project).toContain(`--env-file ${path.join(work, 'staging.env')}`);
    expect(project).toContain('--remove-orphans');
    for (const probe of [
      'api node -e',
      'worker node -e',
      'web node -e',
      'admin node -e',
      'proxy wget',
    ]) {
      expect(
        run.calls.some((call) => call.includes(`exec -T ${probe}`)),
        probe,
      ).toBe(true);
    }
    expect(state()).toEqual({
      current_tag: 'aaa111',
      current_release: releases.a,
      previous_tag: '',
      previous_release: '',
    });
  });

  it('rolls back to the running release with its own files when the new one is not healthy', () => {
    deployScript('a', ['deploy', 'staging', 'aaa111']);

    const run = deployScript('b', ['deploy', 'staging', 'bbb222'], { FAIL_UP: 'bbb222' });

    expect(run.status, run.output).toBe(1);
    expect(steps(run)).toEqual(['pull bbb222 b', 'migrate bbb222 b', 'up bbb222 b', 'up aaa111 a']);
    expect(state().current_tag).toBe('aaa111');
    expect(readFileSync(path.join(work, 'state/zappyo-staging.history'), 'utf8')).toContain(
      'deploy bbb222: failed; rolled back to aaa111',
    );
  });

  it('rolls back when a service starts but is not ready', () => {
    deployScript('a', ['deploy', 'staging', 'aaa111']);

    const run = deployScript(
      'b',
      ['deploy', 'staging', 'bbb222'],
      { UNREADY: 'bbb222' },
      { ZAPPYO_DEPLOY_WAIT_SECONDS: '1' },
    );

    expect(run.status, run.output).toBe(1);
    expect(run.output).toContain('api is not ready');
    expect(steps(run).at(-1)).toBe('up aaa111 a');
    expect(state().current_tag).toBe('aaa111');
  });

  it('changes nothing when the migration, the pull, an image or the pre-deploy command fails', () => {
    deployScript('a', ['deploy', 'staging', 'aaa111']);
    const before = state();

    const migrate = deployScript('b', ['deploy', 'staging', 'bbb222'], { FAIL_MIGRATE: 'bbb222' });
    expect(migrate.status).toBe(1);
    expect(steps(migrate)).toEqual(['pull bbb222 b', 'migrate bbb222 b']);

    const pull = deployScript('b', ['deploy', 'staging', 'bbb222'], { FAIL_PULL: 'bbb222' });
    expect(pull.status).toBe(1);
    expect(steps(pull)).toEqual(['pull bbb222 b']);

    const missing = deployScript('b', ['deploy', 'staging', 'bbb222'], { MISSING: 'bbb222' });
    expect(missing.status).toBe(1);
    expect(missing.output).toContain('is not on this machine');
    expect(steps(missing)).toEqual(['pull bbb222 b']);

    const hook = deployScript(
      'b',
      ['deploy', 'staging', 'bbb222'],
      {},
      { ZAPPYO_DEPLOY_PRE_DEPLOY: 'exit 3' },
    );
    expect(hook.status).toBe(1);
    expect(hook.output).toContain('the pre-deploy command failed; nothing changed');
    expect(steps(hook)).toEqual(['pull bbb222 b']);

    expect(state()).toEqual(before);
  });

  it('reads the pre-deploy command from the settings file, unless the environment sets one', () => {
    const marker = path.join(work, 'backed-up');
    writeFileSync(
      path.join(work, 'deploy.env'),
      `# The backup before every deploy\n\nZAPPYO_DEPLOY_PRE_DEPLOY=echo done > ${marker}\n`,
    );
    const fromFile = deployScript('a', ['deploy', 'staging', 'aaa111']);
    expect(fromFile.status).toBe(0);
    expect(readFileSync(marker, 'utf8')).toBe('done\n');

    const fromEnvironment = deployScript(
      'b',
      ['deploy', 'staging', 'bbb222'],
      {},
      { ZAPPYO_DEPLOY_PRE_DEPLOY: 'exit 3' },
    );
    expect(fromEnvironment.status).toBe(1);
    expect(fromEnvironment.output).toContain('the pre-deploy command failed; nothing changed');

    writeFileSync(path.join(work, 'deploy.env'), 'ZAPPYO_DEPLOY_PROJECT=other\n');
    const refused = deployScript('b', ['deploy', 'staging', 'bbb222']);
    expect(refused.status).toBe(1);
    expect(refused.output).toContain('deploy.env line 1: only ZAPPYO_DEPLOY_PRE_DEPLOY');
    expect(refused.calls).toEqual([]);
  });

  it('tells the pre-deploy command which project, file, release and tag it runs for', () => {
    const seen = path.join(work, 'hook-context');
    const hook = deployScript(
      'b',
      ['deploy', 'staging', 'bbb222'],
      {},
      {
        ZAPPYO_DEPLOY_PRE_DEPLOY: `printf '%s\\n' "$ZAPPYO_HOOK_PROJECT" "$ZAPPYO_HOOK_ENV_FILE" "$ZAPPYO_HOOK_RELEASE_DIR" "$ZAPPYO_HOOK_TAG" > ${seen}`,
      },
    );

    expect(hook.status).toBe(0);
    expect(readFileSync(seen, 'utf8').trim().split('\n')).toEqual([
      'zappyo-staging',
      path.join(work, 'staging.env'),
      releases.b,
      'bbb222',
    ]);
  });

  it('keeps the previous release, removes older images, and rolls back by hand', () => {
    deployScript('a', ['deploy', 'staging', 'aaa111'], {}, { ZAPPYO_DEPLOY_PULL: 'never' });
    // What the machine holds once bbb222 is pulled: an older release, the running one and the new one.
    writeFileSync(
      path.join(work, 'images'),
      ['old000', 'aaa111', 'bbb222']
        .map((tag) => `ghcr.io/owner/zappyo/web:${tag}\nghcr.io/owner/zappyo/api:${tag}`)
        .join('\n') + '\nnginx:1.30-alpine\n',
    );

    const run = deployScript(
      'b',
      ['deploy', 'staging', 'bbb222'],
      {},
      { ZAPPYO_DEPLOY_PULL: 'never' },
    );

    expect(run.status, run.output).toBe(0);
    expect(steps(run)).toEqual(['migrate bbb222 b', 'up bbb222 b']);
    expect(state()).toEqual({
      current_tag: 'bbb222',
      current_release: releases.b,
      previous_tag: 'aaa111',
      previous_release: releases.a,
    });
    expect(readFileSync(path.join(work, 'images'), 'utf8').split('\n').filter(Boolean)).toEqual([
      'ghcr.io/owner/zappyo/web:aaa111',
      'ghcr.io/owner/zappyo/api:aaa111',
      'ghcr.io/owner/zappyo/web:bbb222',
      'ghcr.io/owner/zappyo/api:bbb222',
      'nginx:1.30-alpine',
    ]);

    const back = deployScript('b', ['rollback', 'staging']);
    expect(back.status, back.output).toBe(0);
    expect(steps(back)).toEqual(['up aaa111 a']);
    expect(state()).toEqual({
      current_tag: 'aaa111',
      current_release: releases.a,
      previous_tag: 'bbb222',
      previous_release: releases.b,
    });
  });

  it('starts the current release again when a rollback by hand fails, and says when both fail', () => {
    deployScript('a', ['deploy', 'staging', 'aaa111']);
    deployScript('b', ['deploy', 'staging', 'bbb222']);

    const back = deployScript('b', ['rollback', 'staging'], { FAIL_UP: 'aaa111' });
    expect(back.status).toBe(1);
    expect(steps(back)).toEqual(['up aaa111 a', 'up bbb222 b']);
    expect(state().current_tag).toBe('bbb222');

    const both = deployScript('b', ['rollback', 'staging'], { FAIL_UP: 'aaa111 bbb222' });
    expect(both.status).toBe(2);

    const broken = deployScript('a', ['deploy', 'staging', 'ccc333'], { FAIL_UP: 'ccc333 bbb222' });
    expect(broken.status).toBe(2);
    expect(broken.output).toContain('the rollback to bbb222 failed too');
  });

  it('leaves old images while another deploy runs', () => {
    deployScript('a', ['deploy', 'staging', 'aaa111']);
    writeFileSync(path.join(work, 'images'), 'ghcr.io/owner/zappyo/web:old000\n');
    const holder = spawnSync(
      'flock',
      [
        '--shared',
        path.join(work, 'state/images.lock'),
        'bash',
        path.join(releases.b, 'infrastructure/production/deploy.sh'),
        'deploy',
        'staging',
        'bbb222',
      ],
      {
        encoding: 'utf8',
        env: {
          PATH: `${path.join(work, 'bin')}:${SYSTEM_PATH}`,
          ZAPPYO_DEPLOY_ENV_FILE: path.join(work, 'staging.env'),
          ZAPPYO_DEPLOY_STATE_DIR: path.join(work, 'state'),
          FAKE_LOG: path.join(work, 'docker.log'),
          FAKE_IMAGES: path.join(work, 'images'),
        },
      },
    );

    expect(holder.status, holder.stderr).toBe(0);
    expect(holder.stdout).toContain('old images are left for the next deploy');
    expect(readFileSync(path.join(work, 'images'), 'utf8')).toContain('web:old000');
  });

  it('cannot roll back a first release, and refuses bad input', () => {
    const first = deployScript('a', ['deploy', 'staging', 'aaa111'], { FAIL_UP: 'aaa111' });
    expect(first.status).toBe(1);
    expect(first.output).toContain('there is no earlier release to go back to');
    expect(state()).toEqual({});

    expect(deployScript('a', ['rollback', 'staging']).status).toBe(1);
    const badTag = deployScript('a', ['deploy', 'staging', 'x;rm -rf /']);
    expect(badTag.status).toBe(1);
    expect(badTag.calls).toEqual([]);
    expect(deployScript('a', ['deploy', 'testing', 'aaa111']).output).toContain(
      'must be production or staging',
    );
    expect(deployScript('a', ['launch', 'staging']).status).toBe(1);
  });

  it('runs any compose command for the current release with its tag', () => {
    deployScript('a', ['deploy', 'staging', 'aaa111']);

    const run = deployScript('b', ['compose', 'staging', 'ps', '--all']);

    expect(run.status, run.output).toBe(0);
    expect(run.calls).toEqual([
      expect.stringMatching(
        new RegExp(`^aaa111 compose .*--project-directory ${releases.a} .* ps --all$`),
      ),
    ]);
  });
});

describe('release-files.txt', () => {
  it('copies every file the production Compose file mounts', () => {
    const bundled = readFileSync(
      path.join(ROOT, 'infrastructure/production/release-files.txt'),
      'utf8',
    )
      .split('\n')
      .filter(Boolean);
    const compose = readFileSync(path.join(ROOT, 'docker-compose.prod.yml'), 'utf8');
    const mounted = [...compose.matchAll(/^\s+- \.\/([^:\s]+):/gm)].map((match) => match[1] ?? '');

    expect(mounted.length).toBeGreaterThan(5);
    expect(
      mounted.filter(
        (file) => !bundled.some((entry) => file === entry || file.startsWith(`${entry}/`)),
      ),
    ).toEqual([]);
    for (const entry of bundled) {
      expect(existsSync(path.join(ROOT, entry)), entry).toBe(true);
    }
    expect(bundled).toContain('infrastructure/production');
  });
});
