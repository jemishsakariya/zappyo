/**
 * The release stack the end-to-end tests run against in the nightly CI run (P8-PL-11, decision 0034):
 * the five release images in docker-compose.prod.yml with the test settings of
 * infrastructure/production/check/compose.e2e.yml (scripts/src/release-stack/plan.ts says what differs).
 *
 *   pnpm release-stack up [--skip-build]   build the images (unless asked not to), start the stack, and write
 *                                          the variables the tests need to <work>/test.env (and to
 *                                          $GITHUB_ENV in CI)
 *   pnpm release-stack logs                the last lines of every container's log
 *   pnpm release-stack down                remove the stack, its volumes and the work folder
 *
 * The work folder (the run's certificates, its settings and test.env) is `zappyo-release-stack` in the
 * system's temporary folder. Before the tests, the browsers must trust the run's authority
 * (`E2E_RELEASE_STACK_CA`) and the test runner must find the fixed hosts: the nightly workflow's trust step
 * does both (kyp/testing.md section 6).
 *
 * Needs: Docker with Compose and openssl. Behind a network that re-signs TLS, set DOCKER_BUILD_EXTRA_CA to
 * its certificate file.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { buildImage } from './src/docker/build-image.js';
import { readReleaseStackEnv } from './src/lib/env.js';
import { envFileText, imageTagOf, RELEASE_IMAGES } from './src/prod-check/plan.js';
import { makeCheckCertificates } from './src/prod-check/tls.js';
import {
  firefoxPolicies,
  hostsFileLine,
  RELEASE_STACK_DOMAIN,
  RELEASE_STACK_PROJECT,
  SECRET_TEST_VARIABLES,
  stackComposeArguments,
  stackEnvironment,
  TEST_PORT_NAMES,
  testEnvironment,
  type TestPorts,
} from './src/release-stack/plan.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const WORK = path.join(tmpdir(), 'zappyo-release-stack');
const STACK_ENV_FILE = path.join(WORK, 'stack.env');
const TEST_ENV_FILE = path.join(WORK, 'test.env');

function say(line: string): void {
  process.stdout.write(`${line}\n`);
}

function compose(args: readonly string[]): string {
  return execFileSync('docker', [...stackComposeArguments(STACK_ENV_FILE), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/** A free port on 127.0.0.1 for each of the tests' doors. */
async function freePorts(): Promise<TestPorts> {
  const ports: number[] = [];
  for (const _name of TEST_PORT_NAMES) {
    ports.push(
      await new Promise<number>((resolve, reject) => {
        const server = createServer();
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
          const address = server.address();
          const port = typeof address === 'object' && address !== null ? address.port : 0;
          server.close(() => resolve(port));
        });
      }),
    );
  }
  const [api = 0, web = 0, postgres = 0, redis = 0, garage = 0, mailpit = 0] = ports;
  return { api, web, postgres, redis, garage, mailpit };
}

async function up(skipBuild: boolean): Promise<void> {
  const { extraCaFile, nodeExtraCaCerts, githubEnvFile } = readReleaseStackEnv();
  rmSync(WORK, { recursive: true, force: true });
  const caDirectory = path.join(WORK, 'ca');
  const tlsDirectory = path.join(WORK, 'tls');
  mkdirSync(caDirectory, { recursive: true });
  mkdirSync(tlsDirectory, { recursive: true });
  const caFile = makeCheckCertificates({ caDirectory, tlsDirectory, domain: RELEASE_STACK_DOMAIN });
  // Node's bundle keeps the certificates it already trusted beside the run's authority.
  const nodeCaBundle = path.join(WORK, 'node-ca-bundle.pem');
  const trusted = nodeExtraCaCerts === null ? '' : `${readFileSync(nodeExtraCaCerts, 'utf8')}\n`;
  writeFileSync(nodeCaBundle, `${trusted}${readFileSync(caFile, 'utf8')}`);
  const firefoxPoliciesFile = path.join(WORK, 'firefox-policies.json');
  writeFileSync(firefoxPoliciesFile, firefoxPolicies(caFile));

  const ports = await freePorts();
  const stack = stackEnvironment({ ports, tlsDirectory });
  writeFileSync(STACK_ENV_FILE, envFileText(stack), { mode: 0o600 });
  const tests = testEnvironment({ stack, ports, caFile, nodeCaBundle, firefoxPoliciesFile });
  writeFileSync(TEST_ENV_FILE, envFileText(tests), { mode: 0o600 });

  if (!skipBuild) {
    for (const image of RELEASE_IMAGES) {
      say(`Building ${imageTagOf(image)}…`);
      buildImage({ root: ROOT, image, tag: imageTagOf(image), extraCaFile });
    }
  }

  say(`Starting the release stack as project ${RELEASE_STACK_PROJECT}…`);
  compose(['down', '--volumes', '--remove-orphans']);
  try {
    compose(['up', '--detach', '--wait', '--wait-timeout', '900']);
  } catch (error) {
    say(compose(['ps', '--all']));
    say(compose(['logs', '--tail', '60']));
    throw error;
  }

  if (githubEnvFile !== null) {
    // The run's secrets are thrown away with the stack; they are still kept out of the log.
    for (const name of SECRET_TEST_VARIABLES) {
      say(`::add-mask::${tests[name] ?? ''}`);
    }
    appendFileSync(githubEnvFile, envFileText(tests));
  }
  say(`The release stack is up: https://${RELEASE_STACK_DOMAIN} on 127.0.0.1:443.`);
  say(
    `The tests' variables are in ${TEST_ENV_FILE}${githubEnvFile === null ? '' : ' and $GITHUB_ENV'}.`,
  );
  say(`Before the tests, trust ${caFile} and add to /etc/hosts:\n  ${hostsFileLine()}`);
  // No server Playwright would start builds them here, and the tests read them from dist/.
  say(
    'Then build the packages the tests import:\n  pnpm turbo run build --filter=@zappyo/e2e^... --filter=@zappyo/web^... --filter=@zappyo/admin^...',
  );
}

function down(): void {
  try {
    compose(['down', '--volumes', '--remove-orphans']);
  } catch (error) {
    say(`docker compose down failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
  rmSync(WORK, { recursive: true, force: true });
  say('The release stack is removed.');
}

const [command, ...flags] = process.argv.slice(2);
if (command === 'up') {
  await up(flags.includes('--skip-build'));
} else if (command === 'logs') {
  say(compose(['logs', '--tail', '200']));
} else if (command === 'down') {
  down();
} else {
  say('Usage: pnpm release-stack up [--skip-build] | logs | down');
  process.exitCode = 1;
}
