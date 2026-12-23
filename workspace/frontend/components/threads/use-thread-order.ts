'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { workspaceApi } from '@/lib/api';

export const THREAD_ORDER_SETTING = 'thread_order';

/** One list of row ids per project group (ids are session ids or DM row ids). */
export type ThreadOrder = Record<string, string[]>;

export function readThreadOrder(value: unknown): ThreadOrder {
  const order = (value as { order?: unknown } | null)?.order;
  if (!order || typeof order !== 'object') return {};
  return Object.fromEntries(
    Object.entries(order as Record<string, unknown>)
      .filter(([, ids]) => Array.isArray(ids))
      .map(([scope, ids]) => [scope, (ids as unknown[]).filter((id): id is string => typeof id === 'string')]),
  );
}

/** The conversation order a person arranged by hand, one list per project
 *  group. Kept on the server for the signed-in person (the same store as
 *  thread_projects), so the web app, the desktop app and the phone agree;
 *  sorting every row by hand is personal, never a workspace decision. */
export function useThreadOrder() {
  const [order, setOrder] = useState<ThreadOrder>({});
  const [ready, setReady] = useState(false);
  const saved = useRef('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const remote = await workspaceApi.getPersonalSetting<{ order?: unknown }>(THREAD_ORDER_SETTING);
        if (cancelled) return;
        const next = readThreadOrder(remote.value);
        saved.current = JSON.stringify(next);
        setOrder(next);
      } catch { /* Ordering still works in memory for this session. */ }
      finally { if (!cancelled) setReady(true); }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const json = JSON.stringify(order);
    if (json === saved.current) return;
    const timer = setTimeout(() => {
      workspaceApi.putPersonalSetting(THREAD_ORDER_SETTING, { order })
        .then(() => { saved.current = json; })
        .catch(() => { /* Kept in memory; saved with the next change. */ });
    }, 500);
    return () => clearTimeout(timer);
  }, [order, ready]);

  /** Puts `id` above `before` (or last when null) within one group's list;
   *  `visible` is that list as it is on screen, so new rows keep their place. */
  const move = useCallback((scope: string, id: string, before: string | null, visible: string[]) => {
    setOrder(previous => {
      const next = visible.filter(row => row !== id);
      const index = before ? next.indexOf(before) : -1;
      next.splice(index < 0 ? next.length : index, 0, id);
      return { ...previous, [scope]: next };
    });
  }, []);

  return { order, move };
}
