import type { Point, Rect } from './geometry';

export type Mode = 'off' | 'whip' | 'agentArea';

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

/** Map from command id to Electron accelerator. An empty string or null means no shortcut. */
export type Shortcuts = Record<string, string | null>;

/** The features that are on. The app ignores unknown ids. A missing id uses the default of the feature. */
export type FeatureFlags = Record<string, boolean>;

export interface Config {
  version: number;
  shortcuts: Shortcuts;
  /** The agent area: absolute screen rect in DIP. Null means the default (right 30% of the primary display). */
  agentArea: Rect | null;
  /** true: a hit must touch the mascot. false: a hit anywhere in the agent area counts. */
  whipTheMascot: boolean;
  speak: boolean;
  sound: boolean;
  hitSpeed: number;
  crackSpeed: number;
  hitCooldownMs: number;
  whip: WhipConfig;
  /** Sections that belong to features (for example, `agents`). The key is the feature id. */
  [section: string]: unknown;
}

/** Each message is "<random first> <random second>". */
export interface Words {
  first: string[];
  second: string[];
}

/**
 * The one mascot that all windows share, in global screen coordinates. `hitAt` is Date.now() in ms,
 * so every renderer calculates the same animation phase: hurt at `from`, then a hop to `to`.
 */
export interface SharedMascot {
  from: Point;
  to: Point;
  hitAt: number;
}

/** The state that main sends to every overlay. Coordinates are global. `origin` is the rect of the window. */
export interface RendererState {
  mode: Mode;
  agentArea: Rect;
  showAgentArea: boolean;
  words: Words;
  config: Config;
  mascot: SharedMascot | null;
  /** The mascot feature draws the resting mascot in its own window. The overlays draw only its hop. */
  mascotWindow: boolean;
  origin: Rect;
  /** True if this overlay has the cursor. Only this overlay simulates and draws the whip. */
  active: boolean;
}
