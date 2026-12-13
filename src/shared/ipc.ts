import type { Point, Rect } from './geometry';
import type { RendererState, SharedMascot } from './types';

/** IPC channel names of the whip overlay, shared by main, preload and renderer. */
export const IPC = {
  // main -> renderer
  state: 'state',
  cursor: 'cursor',
  mascot: 'mascot',
  drag: 'drag',
  // renderer -> main
  setTarget: 'set-target',
  cancelTarget: 'cancel-target',
  dragUpdate: 'drag-update',
  mascotHit: 'mascot-hit',
} as const;

/** The API the preload script exposes to the whip overlay as `window.whipApi`. */
export interface WhipApi {
  onState(cb: (s: RendererState) => void): void;
  /** Cursor position, local to the receiving window. */
  onCursor(cb: (p: Point) => void): void;
  onMascot(cb: (m: SharedMascot | null) => void): void;
  /** Drag box to draw, local to the receiving window, or null when the drag ended. */
  onDrag(cb: (r: Rect | null) => void): void;
  /** Window-local rect. */
  setTarget(rect: Rect): void;
  cancelTarget(): void;
  /** Window-local rect, or null when the drag ended. */
  dragUpdate(rect: Rect | null): void;
  mascotHit(): void;
}

/**
 * Generic bridge for feature windows, exposed as `window.sd`. Channels must start with `sd:`;
 * by convention `sd:<feature>:<message>`. New features need no preload changes.
 */
export interface SdBridge {
  send(channel: string, payload?: unknown): void;
  on<T = unknown>(channel: string, cb: (payload: T) => void): void;
}

export const SD_PREFIX = 'sd:';
