/**
 * The certificates of one production-stack check, made with openssl when the check starts and deleted with
 * its folder: a test certificate authority, and an origin certificate it signs for the check's domain and
 * every host the proxy serves: `*.domain`, as each host is one label under the domain (decision 0039). Nothing
 * here is ever committed.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** The subjectAltName line of the origin certificate. */
export function originAltNames(domain: string): string {
  return `subjectAltName=DNS:${domain},DNS:*.${domain}`;
}

function openssl(args: readonly string[]): void {
  execFileSync('openssl', args, { stdio: ['ignore', 'ignore', 'pipe'] });
}

/**
 * Writes the authority in `caDirectory` and `origin.pem` and `origin.key` (what the proxy mounts) in
 * `tlsDirectory`, and returns the authority's certificate file. The
 * nginx master process reads the key as root without the right to override file permissions (the proxy
 * drops every capability it can), so the throwaway test key is readable by everyone; a server's key is
 * owned by root with mode 600 instead (kyp/deployment.md section 4).
 */
export function makeCheckCertificates(options: {
  caDirectory: string;
  tlsDirectory: string;
  domain: string;
}): string {
  const { caDirectory, tlsDirectory, domain } = options;
  const caKey = path.join(caDirectory, 'ca.key');
  const caCert = path.join(caDirectory, 'ca.pem');
  const key = path.join(tlsDirectory, 'origin.key');
  const request = path.join(caDirectory, 'origin.csr');
  const cert = path.join(tlsDirectory, 'origin.pem');
  const extensions = path.join(caDirectory, 'origin.ext');
  openssl([
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    caKey,
    '-out',
    caCert,
    '-days',
    '2',
    '-subj',
    '/CN=Zappyo production-stack check CA',
  ]);
  openssl([
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    key,
    '-out',
    request,
    '-subj',
    `/CN=${domain}`,
  ]);
  writeFileSync(
    extensions,
    `${originAltNames(domain)}\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n`,
  );
  openssl([
    'x509',
    '-req',
    '-in',
    request,
    '-CA',
    caCert,
    '-CAkey',
    caKey,
    '-CAcreateserial',
    '-out',
    cert,
    '-days',
    '2',
    '-extfile',
    extensions,
  ]);
  chmodSync(tlsDirectory, 0o755);
  chmodSync(key, 0o644);
  chmodSync(cert, 0o644);
  return caCert;
}
