'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useT } from '@/lib/i18n';
import { reloadPage } from '@/lib/page-reload';

/** Slow enough that a room full of idle tabs costs the frontend almost nothing,
 *  fast enough that a deployment is offered while people still notice it. */
const CHECK_MS = 60_000;

/**
 * Asks the page to refresh when the frontend was redeployed under an open tab.
 *
 * A deployment swaps the JS under a page that is already running: the tab keeps
 * showing the old build, and the chunks it lazily asks for no longer exist. The
 * first /api/version answer is the deployment this tab belongs to; a later,
 * different answer means a new one is live — so the page offers the refresh
 * with a dialog the person can see and confirm, rather than silently reloading
 * and losing whatever they were in the middle of.
 *
 * Dismissing it keeps it quiet for that build; the next deployment asks again.
 */
export function DeploymentUpdate() {
  const t = useT();
  const loaded = useRef<string | null>(null);
  const offered = useRef<string | null>(null);
  const [pending, setPending] = useState(false);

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
      // rather than ask on every check.
      if (cancelled || !build) return;
      if (!loaded.current) {
        loaded.current = build;
        return;
      }
      if (build === loaded.current || build === offered.current) return;
      offered.current = build;
      setPending(true);
    };

    void check();
    const timer = window.setInterval(check, CHECK_MS);
    // Coming back to the tab should pick a deployment up right away instead of
    // waiting out the interval: visibility covers tab switches, focus window
    // switches — a hidden tab skips the check, a visible one runs it.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  return (
    <Dialog open={pending} onOpenChange={(open) => { if (!open) setPending(false); }}>
      <DialogContent className="sm:max-w-md" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t('deploymentUpdate.ready')}</DialogTitle>
          <DialogDescription>{t('deploymentUpdate.hint')}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="border-t-0 bg-transparent pt-0">
          <Button type="button" variant="ghost" onClick={() => setPending(false)}>
            {t('deploymentUpdate.later')}
          </Button>
          <Button type="button" onClick={reloadPage}>
            {t('deploymentUpdate.refresh')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
