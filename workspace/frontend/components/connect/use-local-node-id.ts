'use client';

import { useEffect, useState } from 'react';
import { desktopHost } from '@/lib/desktop-host';

/** One workspace's memory of the node this browser last paired with. */
function storageKey(workspaceId: string): string {
  return `oa:local-node:${workspaceId}`;
}

/**
 * The node this browser last paired with in `workspaceId`, if any. Browser
 * storage is per profile, not per machine — a helpful hint the page validates
 * against the live device list, never an identity the server trusts.
 */
export function readLocalNode(workspaceId: string): string | null {
  try {
    const value = window.localStorage.getItem(storageKey(workspaceId));
    return value && value.trim() ? value.trim() : null;
  } catch {
    return null; // private mode or storage disabled: simply no memory
  }
}

/** Remember the node this browser just paired, so a later visit still knows it. */
export function rememberLocalNode(workspaceId: string, nodeId: string): void {
  try {
    window.localStorage.setItem(storageKey(workspaceId), nodeId);
  } catch {
    // The badge is an aid, not a requirement; nothing breaks without it.
  }
}

/**
 * Drop the memory — the device no longer exists in this workspace. Pass the
 * id to remove so a stale read cannot clear a newer pairing.
 */
export function forgetLocalNode(workspaceId: string, nodeId?: string): void {
  try {
    if (nodeId && readLocalNode(workspaceId) !== nodeId) return;
    window.localStorage.removeItem(storageKey(workspaceId));
  } catch {
    // Nothing stored, nothing to clear.
  }
}

/**
 * This computer's node in the given workspace, so a device list can mark it.
 * `null` until known, outside the desktop app, or when this computer has not
 * joined that workspace — joining workspace A says nothing about workspace B.
 *
 * The desktop app answers through its host bridge; a plain browser remembers
 * the node it paired with instead, so reopening the page on the same browser
 * still picks the device out.
 */
export function useLocalNodeId(workspaceId: string | undefined, refreshKey?: unknown): string | null {
  const [nodeId, setNodeId] = useState<string | null>(null);
  useEffect(() => {
    setNodeId(workspaceId ? readLocalNode(workspaceId) : null);
    const host = desktopHost();
    if (!workspaceId || !host?.getComputerStatus) return;
    let active = true;
    host.getComputerStatus(workspaceId).then((info) => {
      if (!active || !info.nodeId) return;
      rememberLocalNode(workspaceId, info.nodeId);
      setNodeId(info.nodeId);
    }).catch(() => {});
    return () => { active = false; };
  }, [workspaceId, refreshKey]);
  return nodeId;
}
