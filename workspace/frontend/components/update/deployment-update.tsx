'use client';

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

import { useT } from '@/lib/i18n';

const TOAST_ID = 'workspace-update';
/** Slow enough that a room full of idle tabs costs the frontend almost nothing,
 *  fast enough that a deployment is offered while people still notice it. */
const CHECK_MS = 60_000;

/**
 * Offers a refresh when the frontend was redeployed under an open tab.
 *
 * A deployment swaps the JS under a page that is already running: the tab keeps
 * showing the old build, and the chunks it lazily asks for no longer exist. The
 * first /api/version answer is the deployment this tab belongs to; a later,
 * different answer means a new one is live.
 *
 * The offer is a toast, never a reload — the page can hold an unsent message or
 * a running task, so switching builds is the user's call. Dismissing it keeps
 * it quiet for that build; the next deployment offers again.
 */
export function DeploymentUpdate(): null {
  const t = useT();
  const loaded = useRef<string | null>(null);
  const offered = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      // A hidden tab finds out on its way back (see the visibility listener).
      if (document.visibilityState === 'hidden') return;
      let build: string;
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok) return;
        build = ((await res.json()) as { build?: string }).build ?? '';
      } catch {
        // Offline, or the server restarting mid-deploy. The next check retries.
        return;
      }
      // An empty build is a deployment that cannot name itself: stay quiet
      // rather than offer a refresh on every check.
      if (cancelled || !build) return;
      if (!loaded.current) {
        loaded.current = build;
        return;
      }
      if (build === loaded.current || build === offered.current) return;
      offered.current = build;
      toast(t('deploymentUpdate.ready'), {
        id: TOAST_ID,
        position: 'top-right',
        duration: Infinity,
        action: { label: t('deploymentUpdate.refresh'), onClick: () => window.location.reload() },
        cancel: { label: t('deploymentUpdate.later'), onClick: () => {} },
      });
    };

    void check();
    const timer = window.setInterval(check, CHECK_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [t]);

  return null;
}
