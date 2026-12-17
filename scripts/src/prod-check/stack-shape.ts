/**
 * What the production-stack check reads from `docker inspect` about each container, and the rules the
 * stack must keep (docker-compose.prod.yml): only the proxy publishes ports, every container runs with
 * no-new-privileges, every container but ClamAV has a read-only file system, the app images do not run as
 * root, the migrate step finished with exit code 0, the data network has no way out, and only the proxy
 * mounts the origin certificate's private key (the worker mounts the certificate alone, for its expiry).
 */
import { z } from 'zod';

const InspectSchema = z.array(
  z.object({
    Name: z.string(),
    Config: z.object({
      User: z.string(),
      Labels: z.record(z.string(), z.string()).nullable(),
    }),
    HostConfig: z.object({
      ReadonlyRootfs: z.boolean(),
      SecurityOpt: z.array(z.string()).nullable(),
      PortBindings: z
        .record(
          z.string(),
          z.array(z.object({ HostIp: z.string(), HostPort: z.string() })).nullable(),
        )
        .nullable(),
    }),
    State: z.object({ Status: z.string(), ExitCode: z.number() }),
    Mounts: z.array(z.object({ Source: z.string(), Destination: z.string() })).nullish(),
    NetworkSettings: z.object({
      Networks: z.record(z.string(), z.object({ IPAddress: z.string() })),
    }),
  }),
);

export interface ContainerFacts {
  service: string;
  user: string;
  readOnly: boolean;
  noNewPrivileges: boolean;
  /** `127.0.0.1:18443->8443` for each published port. */
  published: string[];
  status: string;
  exitCode: number;
  /** Network name → address. */
  addresses: Record<string, string>;
  /** Bind mounts and volumes: the host source and the path inside the container. */
  mounts: Array<{ source: string; destination: string }>;
}

/** The facts of every container in `docker inspect` output. */
export function containerFactsOf(inspectJson: string): ContainerFacts[] {
  return InspectSchema.parse(JSON.parse(inspectJson)).map((container) => ({
    service:
      container.Config.Labels?.['com.docker.compose.service'] ?? container.Name.replace(/^\//, ''),
    user: container.Config.User,
    readOnly: container.HostConfig.ReadonlyRootfs,
    noNewPrivileges: (container.HostConfig.SecurityOpt ?? []).some((option) =>
      /^no-new-privileges(:true)?$/.test(option),
    ),
    published: Object.entries(container.HostConfig.PortBindings ?? {}).flatMap(([port, bindings]) =>
      (bindings ?? []).map(
        (binding) => `${binding.HostIp}:${binding.HostPort}->${port.replace('/tcp', '')}`,
      ),
    ),
    status: container.State.Status,
    exitCode: container.State.ExitCode,
    addresses: Object.fromEntries(
      Object.entries(container.NetworkSettings.Networks).map(([name, network]) => [
        name,
        network.IPAddress,
      ]),
    ),
    mounts: (container.Mounts ?? []).map((mount) => ({
      source: mount.Source,
      destination: mount.Destination,
    })),
  }));
}

/** The services built from our Dockerfiles, which run as the `node` user. */
const OUR_IMAGES: ReadonlySet<string> = new Set(['web', 'admin', 'api', 'worker', 'migrate']);
/** ClamAV's entrypoint writes its configuration at start, so its file system stays writable. */
const WRITABLE: ReadonlySet<string> = new Set(['clamav']);
/** The containers that only exist in the check (check/compose.check.yml). */
const CHECK_ONLY: ReadonlySet<string> = new Set(['mailpit']);

/** Where the proxy finds the origin certificate and key, and where the worker reads the certificate. */
const PROXY_TLS_FOLDER = '/etc/nginx/tls';
const WORKER_CERTIFICATE = '/run/zappyo-tls/origin.pem';

/** The key is the proxy's alone; the worker gets the certificate file and nothing else of the folder. */
function tlsProblems(containers: readonly ContainerFacts[]): string[] {
  const folder = containers
    .find((container) => container.service === 'proxy')
    ?.mounts.find((mount) => mount.destination === PROXY_TLS_FOLDER)?.source;
  if (folder === undefined) {
    return ['proxy: does not mount the TLS folder'];
  }
  const problems: string[] = [];
  for (const container of containers) {
    if (container.service === 'proxy') {
      continue;
    }
    for (const mount of container.mounts) {
      const inFolder = mount.source === folder || mount.source.startsWith(`${folder}/`);
      if (
        mount.source.endsWith('/origin.key') ||
        (inFolder && mount.source !== `${folder}/origin.pem`)
      ) {
        problems.push(`${container.service}: mounts ${mount.source}, which holds the TLS key`);
      }
    }
  }
  const worker = containers.find((container) => container.service === 'worker');
  if (
    worker !== undefined &&
    !worker.mounts.some(
      (mount) =>
        mount.source === `${folder}/origin.pem` && mount.destination === WORKER_CERTIFICATE,
    )
  ) {
    problems.push(`worker: does not mount the origin certificate at ${WORKER_CERTIFICATE}`);
  }
  return problems;
}

/** Every broken rule, as one line each; empty when the stack keeps them all. */
export function stackProblems(containers: readonly ContainerFacts[]): string[] {
  const problems: string[] = [];
  const services = new Set(containers.map((container) => container.service));
  for (const expected of [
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
  ]) {
    if (!services.has(expected)) {
      problems.push(`${expected}: no container`);
    }
  }
  for (const container of containers) {
    const { service } = container;
    if (CHECK_ONLY.has(service)) {
      continue;
    }
    if (service !== 'proxy' && container.published.length > 0) {
      problems.push(`${service}: publishes ${container.published.join(', ')}`);
    }
    if (!container.noNewPrivileges) {
      problems.push(`${service}: no-new-privileges is not set`);
    }
    if (!container.readOnly && !WRITABLE.has(service)) {
      problems.push(`${service}: its file system is writable`);
    }
    if (OUR_IMAGES.has(service) && (container.user === '' || container.user === 'root')) {
      problems.push(`${service}: runs as root`);
    }
    if (service === 'migrate') {
      if (container.status !== 'exited' || container.exitCode !== 0) {
        problems.push(`migrate: ${container.status} with exit code ${String(container.exitCode)}`);
      }
    } else if (container.status !== 'running') {
      problems.push(`${service}: ${container.status}`);
    }
  }
  const proxy = containers.find((container) => container.service === 'proxy');
  const proxyPorts = new Set(proxy?.published.map((binding) => binding.split('->')[1]));
  if (
    proxy !== undefined &&
    (proxyPorts.size !== 2 || !proxyPorts.has('8080') || !proxyPorts.has('8443'))
  ) {
    problems.push(`proxy: publishes ${proxy.published.join(', ')} (expected 8080 and 8443 only)`);
  }
  return [...problems, ...tlsProblems(containers)];
}

const NetworkInspectSchema = z.array(z.object({ Name: z.string(), Internal: z.boolean() }));

/** Whether `docker network inspect` says the network is internal (no route out). */
export function isInternalNetwork(inspectJson: string): boolean {
  const [network] = NetworkInspectSchema.parse(JSON.parse(inspectJson));
  return network?.Internal === true;
}
