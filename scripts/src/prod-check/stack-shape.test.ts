import { describe, expect, it } from 'vitest';

import {
  containerFactsOf,
  isInternalNetwork,
  stackProblems,
  type ContainerFacts,
} from './stack-shape.js';

const SERVICES = [
  'proxy',
  'web',
  'admin',
  'api',
  'worker',
  'migrate',
  'postgres',
  'redis',
  'garage',
  'clamav',
];

/** The proxy mounts the whole TLS folder; the worker only the certificate. */
const TLS_MOUNTS: Record<string, ContainerFacts['mounts']> = {
  proxy: [{ source: '/etc/zappyo/tls', destination: '/etc/nginx/tls' }],
  worker: [{ source: '/etc/zappyo/tls/origin.pem', destination: '/run/zappyo-tls/origin.pem' }],
};

function healthyStack(): ContainerFacts[] {
  return SERVICES.map((service) => ({
    service,
    user: ['web', 'admin', 'api', 'worker', 'migrate'].includes(service) ? 'node' : '',
    readOnly: service !== 'clamav',
    noNewPrivileges: true,
    published: service === 'proxy' ? ['127.0.0.1:18080->8080', '127.0.0.1:18443->8443'] : [],
    status: service === 'migrate' ? 'exited' : 'running',
    exitCode: 0,
    addresses: {},
    mounts: TLS_MOUNTS[service] ?? [],
  }));
}

function withChange(service: string, change: Partial<ContainerFacts>): ContainerFacts[] {
  return healthyStack().map((container) =>
    container.service === service ? { ...container, ...change } : container,
  );
}

describe('stackProblems', () => {
  it('flags an app that can read the TLS key, and a worker without the certificate', () => {
    expect(
      stackProblems(
        withChange('api', {
          mounts: [{ source: '/etc/zappyo/tls', destination: '/tls' }],
        }),
      ),
    ).toEqual(['api: mounts /etc/zappyo/tls, which holds the TLS key']);
    expect(
      stackProblems(
        withChange('worker', {
          mounts: [
            { source: '/etc/zappyo/tls/origin.key', destination: '/run/zappyo-tls/origin.pem' },
          ],
        }),
      ),
    ).toEqual([
      'worker: mounts /etc/zappyo/tls/origin.key, which holds the TLS key',
      'worker: does not mount the origin certificate at /run/zappyo-tls/origin.pem',
    ]);
    expect(stackProblems(withChange('proxy', { mounts: [] }))).toEqual([
      'proxy: does not mount the TLS folder',
    ]);
  });

  it('finds nothing wrong with a stack that keeps the rules', () => {
    expect(stackProblems(healthyStack())).toEqual([]);
  });

  it('flags a data store that publishes a port', () => {
    expect(stackProblems(withChange('postgres', { published: ['0.0.0.0:5432->5432'] }))).toEqual([
      'postgres: publishes 0.0.0.0:5432->5432',
    ]);
  });

  it('flags a writable file system, a missing no-new-privileges and root', () => {
    expect(
      stackProblems(withChange('api', { readOnly: false, noNewPrivileges: false, user: '' })),
    ).toEqual([
      'api: no-new-privileges is not set',
      'api: its file system is writable',
      'api: runs as root',
    ]);
  });

  it('flags a migrate step that failed and a missing service', () => {
    const stack = withChange('migrate', { exitCode: 1 }).filter((c) => c.service !== 'redis');

    expect(stackProblems(stack)).toEqual([
      'redis: no container',
      'migrate: exited with exit code 1',
    ]);
  });

  it('flags a proxy that publishes more than 80 and 443', () => {
    expect(
      stackProblems(
        withChange('proxy', {
          published: ['127.0.0.1:18080->8080', '127.0.0.1:18443->8443', '0.0.0.0:8081->8081'],
        }),
      ),
    ).toEqual([
      'proxy: publishes 127.0.0.1:18080->8080, 127.0.0.1:18443->8443, 0.0.0.0:8081->8081 (expected 8080 and 8443 only)',
    ]);
  });

  it('leaves the check-only mail catcher alone', () => {
    expect(
      stackProblems([
        ...healthyStack(),
        {
          service: 'mailpit',
          user: '',
          readOnly: false,
          noNewPrivileges: false,
          published: [],
          status: 'running',
          exitCode: 0,
          addresses: {},
          mounts: [],
        },
      ]),
    ).toEqual([]);
  });
});

describe('containerFactsOf', () => {
  it('reads what the rules need from docker inspect', () => {
    const [facts] = containerFactsOf(
      JSON.stringify([
        {
          Name: '/zappyo-prod-check-proxy-1',
          Config: { User: '', Labels: { 'com.docker.compose.service': 'proxy' } },
          HostConfig: {
            ReadonlyRootfs: true,
            SecurityOpt: ['no-new-privileges:true'],
            PortBindings: { '8443/tcp': [{ HostIp: '127.0.0.1', HostPort: '18443' }] },
          },
          State: { Status: 'running', ExitCode: 0 },
          Mounts: [{ Type: 'bind', Source: '/srv/tls', Destination: '/etc/nginx/tls', RW: false }],
          NetworkSettings: {
            Networks: { 'zappyo-prod-check_edge': { IPAddress: '10.213.77.10' } },
          },
        },
      ]),
    );

    expect(facts).toEqual({
      service: 'proxy',
      user: '',
      readOnly: true,
      noNewPrivileges: true,
      published: ['127.0.0.1:18443->8443'],
      status: 'running',
      exitCode: 0,
      addresses: { 'zappyo-prod-check_edge': '10.213.77.10' },
      mounts: [{ source: '/srv/tls', destination: '/etc/nginx/tls' }],
    });
  });
});

describe('isInternalNetwork', () => {
  it('reads the Internal flag', () => {
    expect(isInternalNetwork(JSON.stringify([{ Name: 'data', Internal: true }]))).toBe(true);
    expect(isInternalNetwork(JSON.stringify([{ Name: 'edge', Internal: false }]))).toBe(false);
  });
});
