'use client';

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

import { draftStore } from '@/components/chat/chat-message-cache';
import { useT } from '@/lib/i18n';
import { reloadPage } from '@/lib/page-reload';
import { hasUnsavedDraft } from '@/lib/unsaved-draft';

const TOAST_ID = 'workspace-update';
/** Slow enough that a room full of idle tabs costs the frontend almost nothing,
 *  fast enough that a deployment is picked up while people still notice it. */
const CHECK_MS = 60_000;

/** The input types holding something a person typed (never checkboxes and the like). */
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number', '']);

/**
 * True while a reload would throw away something the person typed: the Markdown
 * editor's unsaved draft, text sitting in a chat composer (drafts live in
 * memory only), or a form half-filled in an open dialog.
 */
function wouldLoseWork(): boolean {
  if (hasUnsavedDraft()) return true;
  if (Object.values(draftStore).some((text) => text.trim() !== '')) return true;
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[role="dialog"] input, [role="dialog"] textarea')) {
    if (el instanceof HTMLInputElement && !TEXT_INPUT_TYPES.has(el.type)) continue;
    if (el.value.trim() !== '') return true;
  }
  const editable = document.activeElement;
  if (editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement) return editable.value.trim() !== '';
  return editable instanceof HTMLElement && editable.isContentEditable && (editable.textContent ?? '').trim() !== '';
}

/**
 * Takes a new deployment as soon as one is live.
 *
 * A deployment swaps the JS under a page that is already running: the tab keeps
 * showing the old build, and the chunks it lazily asks for no longer exist. The
 * first /api/version answer is the deployment this tab belongs to; a later,
 * different answer means a new one is live — so the page reloads itself onto it
 * instead of waiting for someone to notice and press refresh.
 *
 * The one exception is work in progress. Reloading must not eat an unsent
 * message or an open draft, so when there is any the tab shows a toast saying
 * why it is holding back, and reloads as soon as that work is cleared.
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
      // rather than reload on every check.
      if (cancelled || !build) return;
      if (!loaded.current) {
        loaded.current = build;
        return;
      }
      if (build === loaded.current) return;
      // Nothing typed is at stake: switch builds now. `loaded` is left alone
      // until then, so the next check retries if this one could not.
      if (!wouldLoseWork()) {
        reloadPage();
        return;
      }
      // Work in progress: say why the tab is still on the old build, once.
      if (build === offered.current) return;
      offered.current = build;
      toast(t('deploymentUpdate.ready'), {
        id: TOAST_ID,
        position: 'top-right',
        duration: Infinity,
        description: t('deploymentUpdate.waitingForDraft'),
        action: { label: t('deploymentUpdate.refresh'), onClick: reloadPage },
        cancel: { label: t('deploymentUpdate.later'), onClick: () => {} },
      });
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
  }, [t]);

  return null;
}
