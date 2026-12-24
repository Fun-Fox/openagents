/**
 * Agent CLIs on a device (Claude Code, Codex, OpenCode, …) get ahead of what
 * the workspace shows: the device reports the version it has, and npm knows
 * the version that is current. This module joins the two so the UI can say
 * `Claude Code 2.1.301 → 2.1.357` instead of leaving people to check by hand.
 *
 * The registry is asked from the browser, which is the machine with a network
 * path to npm here — and it sends `Access-Control-Allow-Origin: *`. A deployment
 * without that path simply sees no offer: every failure answers null, never a
 * guess.
 */
import type { AgentCatalogEntry, WorkspaceNode } from '@/lib/types';
import { isOlderVersion } from '@/lib/launcher-version';

/** One lookup per package per hour: releases do not move faster than that. */
const CACHE_MS = 60 * 60 * 1000;
const latestByPackage = new Map<string, { version: string; at: number }>();

/** The npm package a catalog entry installs (`npm install -g @scope/pkg`), if it is npm at all. */
export function npmPackageOf(installCommand: string | null | undefined): string | null {
  const match = /npm\s+(?:i|install)\s+(?:-g|--global)\s+(\S+)/.exec(installCommand || '');
  if (!match) return null;
  const token = match[1];
  // A pinned `pkg@1.2.3` / `@scope/pkg@1.2.3` installs one release; strip it so
  // the comparison is against whatever npm serves now. A bare `@scope/pkg`
  // keeps its leading @.
  const at = token.lastIndexOf('@');
  return at > 0 ? token.slice(0, at) : token;
}

/** The first version-looking token in a CLI's own report (`2.1.301`, `v1.0.86`). */
export function parseCliVersion(reported: string | null | undefined): string | null {
  const match = /(\d+\.\d+(?:\.\d+)?)/.exec(reported || '');
  return match ? match[1] : null;
}

/** Latest published version of an npm package, or null when npm cannot be asked. */
export async function latestNpmVersion(pkg: string, signal?: AbortSignal): Promise<string | null> {
  const cached = latestByPackage.get(pkg);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.version;
  try {
    const res = await fetch(`https://registry.npmjs.org/${pkg}/latest`, { signal, cache: 'no-store' });
    if (!res.ok) return null;
    const version = parseCliVersion(((await res.json()) as { version?: string }).version);
    if (!version) return null;
    latestByPackage.set(pkg, { version, at: Date.now() });
    return version;
  } catch {
    return null;
  }
}

/** An agent CLI on this device that is behind its npm release. */
export interface CliUpdate {
  /** The agent type (`claude`, `codex`, …). */
  type: string;
  label: string;
  current: string;
  latest: string;
  /** What to run on the device to take it. */
  command: string;
}

/** The packages worth asking npm about for this set of devices. */
export function cliPackages(nodes: WorkspaceNode[], catalog: AgentCatalogEntry[]): string[] {
  const packages = new Set<string>();
  for (const node of nodes) {
    for (const runtime of node.runtimes || []) {
      if (!runtime.installed || !parseCliVersion(runtime.version)) continue;
      const pkg = npmPackageOf(catalog.find((entry) => entry.name === runtime.type)?.install_command);
      if (pkg) packages.add(pkg);
    }
  }
  return [...packages].sort();
}

/**
 * Outdated CLIs on one device, given the versions npm last reported. Pure, so
 * the comparison is testable without a network.
 */
export function outdatedClis(
  node: WorkspaceNode,
  catalog: AgentCatalogEntry[],
  latest: Record<string, string>,
): CliUpdate[] {
  const updates: CliUpdate[] = [];
  for (const runtime of node.runtimes || []) {
    if (!runtime.installed) continue;
    const current = parseCliVersion(runtime.version);
    const entry = catalog.find((candidate) => candidate.name === runtime.type);
    const pkg = npmPackageOf(entry?.install_command);
    if (!current || !pkg) continue;
    const available = latest[pkg];
    if (!available || !isOlderVersion(current, available)) continue;
    updates.push({
      type: runtime.type,
      label: entry?.label || runtime.type,
      current,
      latest: available,
      command: `npm install -g ${pkg}@latest`,
    });
  }
  return updates;
}
