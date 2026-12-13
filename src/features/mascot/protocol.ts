// Messages between the mascot window and its controller in main.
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
  /** Pointer position in screen coordinates while captured (cursor fallback on Wayland). */
  pointer: 'sd:mascot:pointer',
} as const;

export interface MascotLayout {
  /** Where the mascot's center sits inside the window. */
  anchor: Point;
  width: number;
  height: number;
}

export interface MascotModelMsg {
  mascot: SharedMascot;
  /** The window's top-left in global coordinates, to place the hop correctly. */
  origin: Point;
}

export interface BadgesMsg {
  waiting: number;
  done: number;
  working: number;
}

/** One-shot reactions the window animates. */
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
