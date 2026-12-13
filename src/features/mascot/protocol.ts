// Messages between the mascot window and its controller in the main process.
import type { Point } from '../../shared/geometry';
import type { SharedMascot } from '../../shared/types';

export const MASCOT_CH = {
  // main -> window
  layout: 'sd:mascot:layout',
  model: 'sd:mascot:model',
  drag: 'sd:mascot:drag',
  motion: 'sd:mascot:motion',
  badges: 'sd:mascot:badges',
  react: 'sd:mascot:react',
  /** The `mascot` config section (MascotConfig). */
  settings: 'sd:mascot:settings',
  // window -> main
  ready: 'sd:mascot:ready',
  press: 'sd:mascot:press',
  release: 'sd:mascot:release',
  menu: 'sd:mascot:menu',
  /** The pointer is over the mascot (true) or over the empty part of the window (false). */
  hit: 'sd:mascot:hit',
  /** The pointer position in screen coordinates during pointer capture (cursor fallback on Wayland). */
  pointer: 'sd:mascot:pointer',
} as const;

export interface MascotLayout {
  /** The position of the mascot center in the window. */
  anchor: Point;
  width: number;
  height: number;
}

export interface MascotModelMsg {
  mascot: SharedMascot;
  /** The top-left corner of the window in global coordinates. The window needs it to place the hop correctly. */
  origin: Point;
}

export interface BadgesMsg {
  waiting: number;
  done: number;
  working: number;
}

/** One-time reactions. The window animates them. */
export type ReactMsg =
  | { kind: 'land'; impact: number }
  | { kind: 'bump'; side: 'x' | 'y' }
  | { kind: 'cheer' }
  | { kind: 'alarm' };

export interface DragMsg {
  active: boolean;
}

export interface MotionMsg {
  vx: number;
  vy: number;
}
