/**
 * Reads the route rows of kyp/backend/api-design.md, so tests can compare them with the routes the app
 * registers (P8-BE-01). A row is `| METHOD[, METHOD] | `path`[, `path`] | access | purpose | phase |`.
 */
import { readFileSync } from 'node:fs';

/** One documented method and path, with the row's Access column. */
export interface DocumentedRoute {
  method: string;
  /** The path as the document writes it: `{param}`, not Fastify's `:param`. */
  path: string;
  access: string;
  /** The row's line number in the file, for messages. */
  line: number;
}

const BACKEND_API_DESIGN = new URL('../../../../kyp/backend/api-design.md', import.meta.url);
const ROOT_API_DESIGN = new URL('../../../../kyp/api-design.md', import.meta.url);

const HTTP_METHOD = '(?:GET|POST|PUT|PATCH|DELETE)';
const ROUTE_ROW = new RegExp(
  `^\\| (${HTTP_METHOD}(?:, ${HTTP_METHOD})*) \\| ((?:\`[^\`]+\`(?:, )?)+) \\| ([^|]*) \\|`,
);
const CODE_SPAN = /`([^`]+)`/g;

/** Every route row of kyp/backend/api-design.md, one entry per method and path. */
export function readDocumentedRoutes(): DocumentedRoute[] {
  const lines = readFileSync(BACKEND_API_DESIGN, 'utf8').split('\n');
  return lines.flatMap((text, index) => {
    const match = ROUTE_ROW.exec(text);
    if (match === null) {
      return [];
    }
    const [, methods = '', paths = '', access = ''] = match;
    return methods.split(', ').flatMap((method) =>
      [...paths.matchAll(CODE_SPAN)].map(([, path = '']) => ({
        method,
        path,
        access: access.trim(),
        line: index + 1,
      })),
    );
  });
}

/** The words written in backticks in a cell: permission keys and rate-limit buckets. */
export function codeSpansOf(cell: string): string[] {
  return [...cell.matchAll(CODE_SPAN)].map(([, word = '']) => word);
}

/** Fastify's `/v1/games/:slug` written as the document writes it: `/v1/games/{slug}`. */
export function documentPathOf(fastifyUrl: string): string {
  return fastifyUrl.replaceAll(/:([A-Za-z]+)/g, '{$1}');
}

/** The text of both API documents, where every error code must be named. */
export function readApiDesignText(): string {
  return `${readFileSync(ROOT_API_DESIGN, 'utf8')}\n${readFileSync(BACKEND_API_DESIGN, 'utf8')}`;
}
