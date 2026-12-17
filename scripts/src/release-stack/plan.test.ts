import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  firefoxPolicies,
  hostsFileLine,
  RELEASE_STACK_OVERRIDE,
  stackComposeArguments,
  stackEnvironment,
  testEnvironment,
  type TestPorts,
} from './plan.js';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const PORTS: TestPorts = {
  api: 41001,
  web: 41002,
  postgres: 41003,
  redis: 41004,
  garage: 41005,
  mailpit: 41006,
};

function read(file: string): string {
  return readFileSync(path.join(ROOT, file), 'utf8');
}

/** The `${NAME:?}` variables a Compose file cannot start without. */
function requiredVariables(file: string): string[] {
  return [...read(file).matchAll(/\$\{([A-Z0-9_]+):\?/g)].map((match) => match[1] ?? '');
}

/** The lines of one service's block in a Compose file (two-space indented service names). */
function serviceBlock(file: string, service: string): string {
  const text = read(file);
  const start = text.indexOf(`\n  ${service}:\n`);
  if (start === -1) {
    return '';
  }
  const rest = text.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z-]+:\n|\n[a-z]+:/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

const stack = stackEnvironment({
  ports: PORTS,
  tlsDirectory: '/tmp/stack/tls',
  random: (bytes) => 'a'.repeat(bytes * 2),
});

describe('stackEnvironment', () => {
  it('sets every variable the production file and the test settings require', () => {
    const required = [
      ...requiredVariables('docker-compose.prod.yml'),
      ...requiredVariables(RELEASE_STACK_OVERRIDE),
    ];

    expect(required.filter((name) => !(name in stack))).toEqual([]);
  });

  it('serves the stack on its own domain, on 443, with its own network', () => {
    expect(stack).toMatchObject({
      ZAPPYO_DOMAIN: 'zappyo.localhost',
      ZAPPYO_PUBLISH_ADDRESS: '127.0.0.1',
      ZAPPYO_HTTP_PORT: '80',
      ZAPPYO_HTTPS_PORT: '443',
      ZAPPYO_EDGE_SUBNET: '10.213.78.0/24',
      ZAPPYO_PROXY_ADDRESS: '10.213.78.10',
      E2E_API_PORT: '41001',
      E2E_MAILPIT_PORT: '41006',
      SMTP_HOST: 'mailpit',
    });
  });
});

describe('the test settings', () => {
  it('leave production mode wherever they turn a test switch on, so the API refusal stays', () => {
    const api = serviceBlock(RELEASE_STACK_OVERRIDE, 'api');

    expect(api).toContain('BOT_CHECK_MODE: test');
    expect(api).toContain('ANALYTICS_TEST_TRAFFIC: allow');
    expect(api).toContain('NODE_ENV: test');
    // The worker shares the API's queues, whose names carry the environment.
    expect(serviceBlock(RELEASE_STACK_OVERRIDE, 'worker')).toContain('NODE_ENV: test');
    expect(serviceBlock(RELEASE_STACK_OVERRIDE, 'worker')).not.toContain('BOT_CHECK_MODE');
  });

  it('leave the production file in production mode with the real bot check', () => {
    const api = serviceBlock('docker-compose.prod.yml', 'api');

    expect(api).toContain('NODE_ENV: production');
    expect(api).toContain('BOT_CHECK_MODE: turnstile');
    expect(api).not.toContain('WEB_ALLOW_INDEXING');
    expect(read('docker-compose.prod.yml')).not.toContain('ANALYTICS_TEST_TRAFFIC');
    expect(read('docker-compose.prod.yml')).not.toContain('NODE_ENV: test');
  });

  it('publish the tests doors on 127.0.0.1 only', () => {
    const published = [...read(RELEASE_STACK_OVERRIDE).matchAll(/^\s+- '([^']+)'$/gm)].map(
      (match) => match[1] ?? '',
    );

    expect(published).toHaveLength(6);
    expect(published.every((port) => port.startsWith('127.0.0.1:${E2E_'))).toBe(true);
  });

  it('are never used by the deploy script', () => {
    const deploy = read('infrastructure/production/deploy.sh');

    expect(deploy).toContain('${ZAPPYO_DEPLOY_COMPOSE_FILES:-docker-compose.prod.yml}');
    expect(deploy).not.toContain('compose.e2e.yml');
  });
});

describe('testEnvironment', () => {
  const tests = testEnvironment({
    stack,
    ports: PORTS,
    caFile: '/tmp/stack/ca/ca.pem',
    nodeCaBundle: '/tmp/stack/node-ca-bundle.pem',
    firefoxPoliciesFile: '/tmp/stack/firefox-policies.json',
  });

  it('points the tests at the stack instead of their own servers', () => {
    expect(tests).toMatchObject({
      E2E_EXTERNAL_SERVERS: 'true',
      E2E_ADMIN_ORIGIN: 'https://admin.zappyo.localhost',
      E2E_WEB_ORIGIN: 'https://zappyo.localhost',
      E2E_API_URL: 'http://127.0.0.1:41001',
      E2E_WEB_INTERNAL_URL: 'http://127.0.0.1:41002',
      E2E_GAME_HOST_ADDRESS: '127.0.0.1:443',
      E2E_WORKER_CONTAINER: 'zappyo-e2e-worker-1',
      WEB_ORIGIN: 'https://zappyo.localhost',
      GAME_DOMAIN: 'play.zappyo.localhost',
      GAME_DOMAIN_PROTOCOL: 'https',
      MAILPIT_URL: 'http://127.0.0.1:41006',
      STORAGE_ENDPOINT: 'http://127.0.0.1:41005',
      NODE_EXTRA_CA_CERTS: '/tmp/stack/node-ca-bundle.pem',
      PLAYWRIGHT_FIREFOX_POLICIES_JSON: '/tmp/stack/firefox-policies.json',
      E2E_RELEASE_STACK_CA: '/tmp/stack/ca/ca.pem',
      E2E_RELEASE_STACK_HOSTS: hostsFileLine(),
    });
  });

  it('uses the stack secrets for the data stores and the internal routes', () => {
    expect(tests.DATABASE_URL).toBe(
      `postgresql://zappyo:${stack.POSTGRES_PASSWORD ?? ''}@127.0.0.1:41003/zappyo`,
    );
    expect(tests.REDIS_URL).toBe(`redis://:${stack.REDIS_PASSWORD ?? ''}@127.0.0.1:41004`);
    expect(tests.STORAGE_ACCESS_KEY_ID).toBe(stack.STORAGE_WORKER_ACCESS_KEY_ID);
    expect(tests.API_INTERNAL_SECRET).toBe(stack.API_INTERNAL_SECRET);
    expect(tests.REVALIDATE_SECRET).toBe(stack.REVALIDATE_SECRET);
  });
});

describe('the trust and host helpers', () => {
  it('install the run authority in Firefox through a policy', () => {
    expect(JSON.parse(firefoxPolicies('/tmp/stack/ca/ca.pem'))).toEqual({
      policies: { Certificates: { Install: ['/tmp/stack/ca/ca.pem'] } },
    });
  });

  it('name every fixed host in one /etc/hosts line', () => {
    expect(hostsFileLine()).toBe(
      '127.0.0.1 zappyo.localhost www.zappyo.localhost admin.zappyo.localhost assets.zappyo.localhost uploads.zappyo.localhost',
    );
  });

  it('start the production file with the test settings on top', () => {
    expect(stackComposeArguments('/tmp/stack/stack.env')).toEqual([
      'compose',
      '-p',
      'zappyo-e2e',
      '-f',
      'docker-compose.prod.yml',
      '-f',
      'infrastructure/production/check/compose.e2e.yml',
      '--env-file',
      '/tmp/stack/stack.env',
    ]);
  });
});
