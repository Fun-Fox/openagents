'use client';

import { useEffect, useMemo, useState } from 'react';
import type { AgentCatalogEntry, WorkspaceNode } from '@/lib/types';
import { cliPackages, latestNpmVersion, outdatedClis, type CliUpdate } from '@/lib/agent-cli-updates';

/**
 * Which agent CLIs on these devices are behind their npm release.
 *
 * One lookup per package, cached for an hour in the module (see
 * lib/agent-cli-updates). Devices with nothing installed, or types the catalog
 * does not install from npm, simply never appear.
 */
export function useCliUpdates(
  nodes: WorkspaceNode[],
  catalog: AgentCatalogEntry[],
): Record<string, CliUpdate[]> {
  const packages = useMemo(() => cliPackages(nodes, catalog), [nodes, catalog]);
  const key = packages.join('|');
  const [latest, setLatest] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    let active = true;
    Promise.all(key.split('|').map(async (pkg) => [pkg, await latestNpmVersion(pkg, controller.signal)] as const))
      .then((pairs) => {
        if (!active) return;
        const found: Record<string, string> = {};
        for (const [pkg, version] of pairs) if (version) found[pkg] = version;
        setLatest((prev) => ({ ...prev, ...found }));
      })
      .catch(() => {});
    return () => { active = false; controller.abort(); };
  }, [key]);

  return useMemo(() => {
    const byNode: Record<string, CliUpdate[]> = {};
    for (const node of nodes) {
      const updates = outdatedClis(node, catalog, latest);
      if (updates.length) byNode[node.nodeId] = updates;
    }
    return byNode;
  }, [nodes, catalog, latest]);
}
