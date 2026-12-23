'use client';

import { useCallback, useEffect, useRef } from 'react';
import { Spinner } from '@/components/ui/spinner';
import { workspaceApi } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { BrowserTab } from '@/lib/types';
import type { useBrowserControl } from './use-browser-control';
import type { BrowserSession } from './use-browser-session';
import { BrowserRecoveryCard } from './browser-recovery-card';
import { BrowserControlLayer } from './browser-control-layer';
import type { StreamQuality } from '@/lib/browser-stream-quality';

type SendInput = ReturnType<typeof useBrowserControl>['input'];

/**
 * The live view is embedded chrome-less; the workspace draws the browser around it.
 * Full views ask for the sharper stream by default (the low preset downscales a
 * 1920px page to 1024px JPEG); small ones and anyone who picks it get low.
 */
export function embedUrl(liveUrl: string, quality: StreamQuality): string {
  return liveUrl + (liveUrl.includes('?') ? '&' : '?') + `embed=1&q=${quality}`;
}

/** A local tab's screenshot, clickable and typed into while you have control. */
function ScreenshotSurface({ tab, src, controlling, keyboardRef, sendInput }: {
  tab: BrowserTab;
  src: string;
  controlling: boolean;
  keyboardRef: BrowserSession['keyboardRef'];
  sendInput: SendInput;
}) {
  const t = useT();
  const composingRef = useRef(false);
  // The page keeps whatever viewport it opened with; a screenshot of a 1440px
  // page shown in an 800px panel shrinks the text. Report the box the
  // screenshot is actually shown in so the tab reflows to it. Cloud tabs never
  // reach here: their live view is an iframe that fills the panel already.
  const surfaceRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLImageElement>(null);
  const sentViewport = useRef('');
  const lastSendAt = useRef(0);
  const target = useCallback(() => {
    const area = surfaceRef.current?.parentElement;
    if (!area) return null;
    const width = Math.min(2400, Math.round(area.clientWidth - 32));
    const height = Math.min(1600, Math.round(area.clientHeight - 32));
    return width >= 320 && height >= 240 ? { width, height } : null;
  }, []);
  const sendViewport = useCallback((force = false) => {
    const size = target();
    if (!size) return;
    const key = `${size.width}x${size.height}`;
    if (!force && key === sentViewport.current) return;
    if (force && Date.now() - lastSendAt.current < 1500) return;
    sentViewport.current = key;
    lastSendAt.current = Date.now();
    void workspaceApi.setBrowserViewport(tab.id, size.width, size.height)
      .catch((error) => {
        // Leave sentViewport set: the frame handler below retries once the
        // page shows a size that still disagrees with the panel.
        console.warn('[viewport] resize request failed', size, error);
      });
  }, [tab.id, target]);
  useEffect(() => {
    const area = surfaceRef.current?.parentElement;
    if (!area) return;
    let timer = 0;
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(() => sendViewport(), 300); };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(area);
    schedule();
    // The observer alone is not enough: the panel can change width without this
    // element being the one that resized (a docked devtools, a layout switch),
    // and a stale observed node goes quiet after a re-render. A slow poll costs
    // nothing — sendViewport only talks to the server when the size changed.
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') sendViewport();
    }, 2000);
    window.addEventListener('resize', schedule);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(poll);
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
    };
  }, [sendViewport]);
  // A frame proves what the page really renders at: if that disagrees with the
  // panel (a request landed while the tab was busy, or the layout moved before
  // the observer fired), ask again. The 1.5 s guard in sendViewport keeps a
  // stubborn failure from becoming a request loop.
  const alignFrame = () => {
    const size = target();
    const frame = frameRef.current;
    if (!size || !frame?.naturalWidth) return;
    if (Math.abs(frame.naturalWidth - size.width) > 16) sendViewport(true);
  };
  return (
    <div ref={surfaceRef} className="flex w-full justify-center overflow-auto p-4">
      <textarea ref={keyboardRef} className="sr-only" tabIndex={controlling ? 0 : -1} disabled={!controlling}
        aria-label={t('browser.controlInstructions')} autoComplete="off" autoCapitalize="off" spellCheck={false}
        onCompositionStart={() => { composingRef.current = true; }}
        onCompositionEnd={event => {
          composingRef.current = false;
          if (controlling && event.data) sendInput({ kind: 'text', text: event.data });
          event.currentTarget.value = '';
        }}
        onInput={event => {
          if (composingRef.current || !controlling) return;
          const text = event.currentTarget.value;
          if (text) sendInput({ kind: 'text', text: text.slice(0, 10000) });
          event.currentTarget.value = '';
        }}
        onKeyDown={event => {
          if (!controlling) return;
          event.stopPropagation();
          if (composingRef.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'Escape') { event.currentTarget.blur(); return; }
          if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') return;
          if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) return;
          event.preventDefault();
          sendInput({ kind: 'key', key: [event.ctrlKey && 'Control', event.metaKey && 'Meta', event.altKey && 'Alt', event.shiftKey && 'Shift', event.key].filter(Boolean).join('+') });
        }}
        onKeyUp={event => event.stopPropagation()}
        onPaste={event => {
          if (!controlling) return;
          event.preventDefault(); event.stopPropagation();
          sendInput({ kind: 'text', text: event.clipboardData.getData('text/plain').slice(0, 10000) });
        }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={frameRef}
        src={src}
        alt={t('browser.screenshotOf', { url: tab.url })}
        onLoad={alignFrame}
        className={cn('max-w-full rounded-lg border border-border shadow-sm outline-none focus:ring-2 focus:ring-primary', controlling && 'cursor-pointer')}
        draggable={false}
        tabIndex={-1}
        role={controlling ? 'application' : undefined}
        aria-label={controlling ? t('browser.controlInstructions') : undefined}
        onClick={(event) => {
          if (!controlling) return;
          keyboardRef.current?.focus({ preventScroll: true });
          const rect = event.currentTarget.getBoundingClientRect();
          sendInput({ kind: 'click', x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height });
        }}
        onWheel={(event) => {
          if (!controlling) return;
          const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 500 : 1;
          sendInput({ kind: 'scroll', delta_x: Math.max(-2000, Math.min(2000, event.deltaX * scale)), delta_y: Math.max(-2000, Math.min(2000, event.deltaY * scale)) });
        }}
      />
    </div>
  );
}

/** The page itself: the live view, a screenshot, or why there is neither. */
export function BrowserViewport({ tab, session, controlling, controlBusy, onToggleControl, sendInput, agentActive, activityLabel, quality }: {
  tab: BrowserTab;
  session: BrowserSession;
  controlling: boolean;
  controlBusy: boolean;
  onToggleControl: () => void;
  sendInput: SendInput;
  agentActive: boolean;
  activityLabel: string | null;
  quality: StreamQuality;
}) {
  const t = useT();
  const { sessionDead, sessionAsleep, reconnecting, recoveryError, screenshotUrl, loading, liveRevision, liveFrameRef } = session;
  const asleep = sessionAsleep || tab.asleep;
  return (
    <div
      className={cn(
        'relative flex flex-1 items-start justify-center min-h-0 overflow-hidden bg-muted/30 transition-shadow',
        agentActive && 'ring-2 ring-info/55 ring-inset',
      )}
    >
      {sessionDead || asleep ? (
        <BrowserRecoveryCard
          tab={tab}
          screenshotUrl={screenshotUrl}
          asleep={!!asleep}
          reconnecting={reconnecting}
          error={recoveryError}
          onReconnect={session.handleReconnect}
          onReplace={sessionDead && tab.contextId ? session.handleReplace : undefined}
        />
      ) : reconnecting || (!tab.liveUrl && loading && !screenshotUrl) ? (
        <div className="flex h-full w-full items-center justify-center text-muted-foreground">
          <Spinner className="size-6" />
        </div>
      ) : tab.liveUrl ? (
        <iframe
          key={`${tab.id}:${liveRevision}:${quality}`}
          ref={liveFrameRef}
          onLoad={() => { if (controlling) liveFrameRef.current?.focus(); }}
          src={embedUrl(tab.liveUrl, quality)}
          tabIndex={controlling ? 0 : -1}
          inert={!controlling}
          className="h-full w-full border-0"
          allow="clipboard-read; clipboard-write"
          title={t('browser.liveBrowser', { url: tab.url })}
        />
      ) : screenshotUrl ? (
        <ScreenshotSurface tab={tab} src={screenshotUrl} controlling={controlling} keyboardRef={session.keyboardRef} sendInput={sendInput} />
      ) : (
        <div className="flex h-full items-center justify-center text-muted-foreground">
          <p className="text-sm">{t('browser.noScreenshot')}</p>
        </div>
      )}

      {tab.liveUrl && !sessionDead && !asleep && !reconnecting && (
        <BrowserControlLayer controlling={controlling} busy={controlBusy} agentActive={agentActive} activityLabel={activityLabel} onToggle={onToggleControl} />
      )}
    </div>
  );
}
