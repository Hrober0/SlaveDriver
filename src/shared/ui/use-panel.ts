// The renderer part of the panel protocol (src/shared/panel.ts), as a React hook.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { SdBridge } from '../ipc';
import { panelChannels } from '../panel';

declare global {
  interface Window {
    sd: SdBridge;
  }
}

export interface PanelState<T> {
  payload: T | null;
  /** Increases by 1 on every open. */
  seq: number;
  /** True: fade the content in. False: render the content invisible. */
  shown: boolean;
  /** Asks main to close the panel (for example, on Esc). */
  dismiss(): void;
}

/** Style for the root element of the panel. It is invisible until main sets the size, then it fades in quickly (RULES.md U2, U3). */
export const panelStyle = (shown: boolean): React.CSSProperties => ({
  opacity: shown ? 1 : 0,
  transform: shown ? 'none' : 'translateY(-6px) scale(0.985)',
  transition: shown ? 'opacity 140ms ease-out, transform 180ms cubic-bezier(0.2, 0.9, 0.3, 1)' : 'none',
});

const twoFrames = (fn: () => void): (() => void) => {
  let b = 0;
  const a = requestAnimationFrame(() => { b = requestAnimationFrame(fn); });
  return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); };
};

export function usePanel<T>(id: string, root: RefObject<HTMLElement | null>): PanelState<T> {
  const sd = window.sd;
  const ch = useRef(panelChannels(id)).current;
  const [payload, setPayload] = useState<T | null>(null);
  const [seq, setSeq] = useState(0);
  const [shown, setShown] = useState(false);
  const [closing, setClosing] = useState(0);

  useEffect(() => {
    sd.on<T>(ch.open, (p) => {
      setShown(false);
      setPayload(p);
      setSeq((n) => n + 1);
    });
    sd.on(ch.sized, () => setShown(true));
    sd.on(ch.close, () => {
      setShown(false);
      setClosing((n) => n + 1);
    });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') sd.send(ch.dismiss); };
    addEventListener('keydown', esc);
    sd.send(ch.ready);
    return () => removeEventListener('keydown', esc);
  }, []);

  // The new content is in the DOM. After the paint, report the height. Main sets the window size, then sends `sized`.
  useLayoutEffect(() => {
    if (!seq) return;
    return twoFrames(() => sd.send(ch.painted, root.current?.getBoundingClientRect().height ?? 0));
  }, [seq]);

  // Close: let the empty frame reach the screen. Then let main hide the window.
  useLayoutEffect(() => {
    if (!closing) return;
    return twoFrames(() => sd.send(ch.cleared));
  }, [closing]);

  // Size changes while the panel is open (for example, typed text filters the list).
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => sd.send(ch.height, el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return { payload, seq, shown, dismiss: () => sd.send(ch.dismiss) };
}
