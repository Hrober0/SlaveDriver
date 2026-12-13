import type { Point, Rect } from './geometry';
import type { RendererState, SharedMascot } from './types';

/** IPC channel names of the overlay. Main, preload and renderer use them. */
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

/** The API that the preload script gives to the overlay as `window.whipApi`. */
export interface WhipApi {
  onState(cb: (s: RendererState) => void): void;
  /** Cursor position, in coordinates of the receiving window. */
  onCursor(cb: (p: Point) => void): void;
  onMascot(cb: (m: SharedMascot | null) => void): void;
  /** Drag box to draw, in coordinates of the receiving window. Null when the drag ended. */
  onDrag(cb: (r: Rect | null) => void): void;
  /** Rect in window coordinates. */
  setTarget(rect: Rect): void;
  cancelTarget(): void;
  /** Rect in window coordinates. Null when the drag ended. */
  dragUpdate(rect: Rect | null): void;
  mascotHit(): void;
}

/**
 * Generic bridge for feature windows, available as `window.sd`. Channels must start with `sd:`.
 * The convention is `sd:<feature>:<message>`. A new feature needs no change to the preload script.
 */
export interface SdBridge {
  send(channel: string, payload?: unknown): void;
  on<T = unknown>(channel: string, cb: (payload: T) => void): void;
}

export const SD_PREFIX = 'sd:';
