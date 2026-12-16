/**
 * The redirect rules (P4-BE-03, kyp/frontend/routing-and-rendering.md section 7): redirects never chain and
 * never loop. Pure functions over the stored redirects, so each rule has a unit test.
 *
 * - A new redirect A→B where B already redirects to C is stored as A→C (the chain collapses).
 * - Redirects that pointed at A (X→A) are moved to A's final target, so they do not chain through A.
 * - A redirect whose target leads back to its own path (A→B→A, or A→A) is a loop and is refused.
 */

/** Where each stored redirect goes: `from` → `to`. */
export type RedirectTargets = ReadonlyMap<string, string>;

/** Longer than any chain the rules let exist (each stored target is final); a guard against bad data. */
const MAX_CHAIN_STEPS = 20;

/**
 * Where a path finally leads by following the stored redirects, or `null` when the way leads back to a path
 * already passed (a loop).
 */
export function finalTargetOf(targets: RedirectTargets, start: string): string | null {
  const seen = new Set<string>([start]);
  let current = start;
  for (let step = 0; step < MAX_CHAIN_STEPS; step += 1) {
    const next = targets.get(current);
    if (next === undefined) {
      return current;
    }
    if (seen.has(next)) {
      return null;
    }
    seen.add(next);
    current = next;
  }
  return null;
}

export type RedirectPlan =
  | {
      ok: true;
      /** The target to store: the final one. */
      toPath: string;
      /** Paths whose redirects now point at `fromPath` and must point at `toPath` instead. */
      repoint: string[];
    }
  | { ok: false; reason: 'LOOP' };

/**
 * What saving `fromPath` → `toPath` means against the other stored redirects (the redirect being edited is
 * left out of `targets` by the caller).
 */
export function planRedirect(
  targets: RedirectTargets,
  fromPath: string,
  toPath: string,
): RedirectPlan {
  const others = new Map(targets);
  others.delete(fromPath);
  const finalTarget = finalTargetOf(others, toPath);
  if (finalTarget === null || finalTarget === fromPath) {
    return { ok: false, reason: 'LOOP' };
  }
  const repoint = [...others].flatMap(([from, to]) => (to === fromPath ? [from] : []));
  if (repoint.includes(finalTarget)) {
    // X→A while A now leads to X: X would redirect to itself.
    return { ok: false, reason: 'LOOP' };
  }
  return { ok: true, toPath: finalTarget, repoint };
}
