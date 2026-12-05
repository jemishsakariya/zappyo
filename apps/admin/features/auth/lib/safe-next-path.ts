/**
 * The page to return to after signing in, from the `next` parameter. Only a path on this site is accepted
 * (`/games?page=2`). Anything that could leave the site — `https://…`, `//evil.example`, `/\evil.example`,
 * `javascript:…` — or that is not text gives `null`, so an outside link cannot use the sign-in screen to
 * send an admin elsewhere.
 */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2000) {
    return null;
  }
  // One leading slash, then not a second slash or backslash (protocol-relative URLs).
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return null;
  }
  // Browsers drop tabs and newlines inside URLs, which could turn "/\t/evil" into "//evil".
  if (hasControlCharacterOrBackslash(value)) {
    return null;
  }
  // Resolving against a dummy origin must keep that origin.
  const resolved = new URL(value, 'https://admin.invalid');
  if (resolved.origin !== 'https://admin.invalid') {
    return null;
  }
  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}

function hasControlCharacterOrBackslash(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || code === 0x7f || character === '\\') {
      return true;
    }
  }
  return false;
}
