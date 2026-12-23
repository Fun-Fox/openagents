/**
 * The connector (agent launcher) release this deployment expects.
 *
 * Baked in at build time from the packaged `packages/agent-connector` version,
 * so the "update to X" a device is told matches the bundle the workspace was
 * built from — no registry lookup at runtime, which a self-hosted deployment
 * behind a firewall could not make anyway. Blank when a deployment pinned none,
 * and then nothing is flagged.
 */
export function expectedLauncherVersion(): string {
  return (process.env.NEXT_PUBLIC_LAUNCHER_VERSION || '').trim().replace(/^v/, '');
}

/** Numeric segments of `0.2.276`, or null when it does not look like a version. */
function segments(version: string): number[] | null {
  const parts = version.replace(/^v/, '').split('.');
  const numbers = parts.map((part) => Number.parseInt(part, 10));
  return numbers.length && numbers.every((n) => Number.isFinite(n) && n >= 0) ? numbers : null;
}

/**
 * True when `current` is an older release than `expected`. Unreadable inputs
 * read as "not older": callers use this to warn, and a wrong warning about an
 * upgrade that does not exist is worse than none.
 */
export function isOlderVersion(current: string | null | undefined, expected: string | null | undefined): boolean {
  if (!current || !expected) return false;
  const a = segments(current);
  const b = segments(expected);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left < right;
  }
  return false;
}

/**
 * True when the device runs an older connector than this deployment expects.
 * A newer device (updated by hand), an unreadable version, or a deployment
 * that pinned nothing is not outdated — saying so would only mislead.
 */
export function launcherOutdated(version: string | null | undefined, expected = expectedLauncherVersion()): boolean {
  return isOlderVersion(version, expected);
}
