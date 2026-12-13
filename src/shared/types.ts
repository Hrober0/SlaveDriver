import type { Point, Rect } from './geometry';

export type Mode = 'off' | 'whip' | 'target';

export interface WhipConfig {
  segments: number;
  segmentLength: number;
  handleSegments: number;
  gravity: number;
  damping: number;
  drag: number;
  stiffness: number;
  iterations: number;
}

/** Command id -> Electron accelerator. Empty string or null = not bound. */
export type Shortcuts = Record<string, string | null>;

/** Which features are on. Unknown ids are ignored; missing ids use the feature's default. */
export type FeatureFlags = Record<string, boolean>;

export interface Config {
  version: number;
  shortcuts: Shortcuts;
  /** Absolute screen rect in DIP, or null for the default (right 30% of the primary display). */
  target: Rect | null;
  /** true: you must hit the mascot. false: anywhere in the agent area counts. */
  whipTheMascot: boolean;
  speak: boolean;
  sound: boolean;
  hitSpeed: number;
  crackSpeed: number;
  hitCooldownMs: number;
  whip: WhipConfig;
  /** Feature-owned sections (e.g. `agents`), keyed by feature id. */
  [section: string]: unknown;
}

/** Messages are "<random first> <random second>". */
export interface Words {
  first: string[];
  second: string[];
}

/**
 * The one mascot shared by every window, in global screen coordinates. `hitAt` is Date.now() ms so
 * every renderer derives the same animation phase: hurt at `from`, then a hop to `to`.
 */
export interface SharedMascot {
  from: Point;
  to: Point;
  hitAt: number;
}

/** What main pushes to every whip overlay window. Coordinates are global; `origin` is the window's. */
export interface RendererState {
  mode: Mode;
  target: Rect;
  showTarget: boolean;
  words: Words;
  config: Config;
  mascot: SharedMascot | null;
  /** The mascot feature draws the resting mascot in its own window; overlays only draw its hop. */
  mascotWindow: boolean;
  origin: Rect;
  /** This overlay has the cursor (only it simulates/draws the whip). */
  active: boolean;
}
