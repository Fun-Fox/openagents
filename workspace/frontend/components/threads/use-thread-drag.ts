'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

/** A hold this long lifts a row on a touch screen; a shorter tap stays a tap. */
const LONG_PRESS_MS = 400;
/** Movement that turns a hold into a scroll before it lifts. */
const SCROLL_CANCEL_PX = 8;
/** Movement that starts a drag on a mouse, which needs no hold. */
const MOUSE_START_PX = 3;

export interface RowDrop {
  id: string;
  /** The row the pointer was released over, if any. */
  overId: string | null;
  /** The project group the pointer was released in, if any. */
  overProject: string | null;
}

/**
 * One pointer-based drag for the conversation rows, shared by mouse and touch:
 * a mouse drags as soon as it moves, a finger has to hold first so a swipe
 * still scrolls the list. The list is a scroll area, so a lift also blocks
 * touch scrolling under the finger until it is released.
 */
export function useThreadDrag(onDrop: (drop: RowDrop) => void) {
  const handler = useRef(onDrop);
  handler.current = onDrop;
  const [lifted, setLifted] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [overProject, setOverProject] = useState<string | null>(null);
  const press = useRef<{ id: string; x: number; y: number; timer: number | null; active: boolean } | null>(null);
  /** Set when a drag ends, so the click the browser fires next opens nothing. */
  const swallowed = useRef(false);
  const blockScroll = useRef<((event: TouchEvent) => void) | null>(null);

  const clear = useCallback(() => {
    if (press.current?.timer) window.clearTimeout(press.current.timer);
    press.current = null;
    if (blockScroll.current) {
      window.removeEventListener('touchmove', blockScroll.current);
      blockScroll.current = null;
    }
    // A mouse drag across rows would otherwise select their text.
    document.body.style.userSelect = '';
    setLifted(null);
    setOverId(null);
    setOverProject(null);
  }, []);

  const lift = useCallback((id: string) => {
    setOverId(null);
    setOverProject(null);
    setLifted(id);
    document.body.style.userSelect = 'none';
    // Without this the browser scrolls the list instead of moving the row.
    const stop = (event: TouchEvent) => event.preventDefault();
    blockScroll.current = stop;
    window.addEventListener('touchmove', stop, { passive: false });
  }, []);

  useEffect(() => {
    const under = (x: number, y: number) => {
      const element = document.elementFromPoint(x, y);
      const row = element?.closest<HTMLElement>('[data-thread-row]');
      const project = element?.closest<HTMLElement>('[data-project-drop]');
      return { rowId: row?.dataset.threadRow ?? null, projectId: project?.dataset.projectDrop ?? null };
    };
    const onMove = (event: PointerEvent) => {
      const current = press.current;
      if (!current || !current.active) {
        // A hold that turns into a scroll is a scroll, not a lift.
        if (current?.timer) {
          if (Math.abs(event.clientX - current.x) > SCROLL_CANCEL_PX || Math.abs(event.clientY - current.y) > SCROLL_CANCEL_PX) {
            window.clearTimeout(current.timer);
            press.current = null;
          }
          return;
        }
        if (!current) return;
        if (Math.abs(event.clientX - current.x) < MOUSE_START_PX && Math.abs(event.clientY - current.y) < MOUSE_START_PX) return;
        current.active = true;
        lift(current.id);
      }
      const hit = under(event.clientX, event.clientY);
      setOverId(hit.rowId);
      setOverProject(hit.projectId);
    };
    const onUp = (event: PointerEvent) => {
      const current = press.current;
      if (!current) return;
      const active = current.active;
      const id = current.id;
      clear();
      if (!active) return;
      swallowed.current = true;
      // The click follows immediately; the timer only clears the flag when no
      // click comes at all (released over empty space).
      window.setTimeout(() => { swallowed.current = false; }, 300);
      const hit = under(event.clientX, event.clientY);
      handler.current({ id, overId: hit.rowId, overProject: hit.projectId });
    };
    const onCancel = () => clear();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      // Unmounted mid-drag: leave the page as it was found.
      if (press.current?.timer) window.clearTimeout(press.current.timer);
      if (blockScroll.current) window.removeEventListener('touchmove', blockScroll.current);
      document.body.style.userSelect = '';
    };
  }, [clear, lift]);

  // Holding a row on a phone otherwise raises the browser's own menu.
  useEffect(() => {
    if (!lifted) return;
    const onContext = (event: Event) => event.preventDefault();
    window.addEventListener('contextmenu', onContext);
    return () => window.removeEventListener('contextmenu', onContext);
  }, [lifted]);

  const start = useCallback((event: React.PointerEvent, id: string) => {
    if (event.button !== 0) return;
    // The row menu and any control inside the row keep their own gestures.
    if ((event.target as HTMLElement).closest('button, a, input, [role="menu"]')) return;
    swallowed.current = false;
    if (event.pointerType === 'mouse') {
      press.current = { id, x: event.clientX, y: event.clientY, timer: null, active: false };
      return;
    }
    const timer = window.setTimeout(() => {
      const current = press.current;
      if (!current) return;
      current.active = true;
      current.timer = null;
      lift(current.id);
    }, LONG_PRESS_MS);
    press.current = { id, x: event.clientX, y: event.clientY, timer, active: false };
  }, [lift]);

  /** True for the one click that follows a drag: that row must not also open. */
  const swallowClick = useCallback(() => {
    if (!swallowed.current) return false;
    swallowed.current = false;
    return true;
  }, []);

  return { lifted, overId, overProject, start, swallowClick };
}
