// The motion rules of the mascot as numbers. Each value implements a rule in RULES.md ("Mascot
// behaviour"). Change the rule there first. Then change the number here.

/** How the mascot moves when nothing happens. The default is calm: the mascot stays next to your work. */
export const IDLE = {
  /** Breathing, not bobbing: one slow, very small squash cycle. (Rule M2: loops are slow and small.) */
  breathPeriodMs: 4200,
  breathAmount: 0.018,
  /** Blinks: random gaps, never a rhythm. (Rule M3.) */
  blinkGapMinMs: 4000,
  blinkGapMaxMs: 10000,
  blinkMs: 120,
  doubleBlinkChance: 0.15,
  /** Sometimes the mascot looks around for a short time. (Rule M3: rare, short, random.) */
  glanceGapMinMs: 25000,
  glanceGapMaxMs: 70000,
  glanceMs: 1400,
} as const;

/** Asleep: the mascot sleeps after some time without events. (Rule M4.) */
export const SLEEP = {
  breathPeriodMs: 6500,
  breathAmount: 0.03,
  /** A faint "z" rises one time per this interval. */
  zEveryMs: 5000,
  zRiseMs: 3000,
} as const;

/**
 * While an agent works, the mascot looks at the work and shows the work (Rule M9). It uses one of
 * these styles (config.json `mascot.workingAnimation`):
 * - gears:  two small gears above its head turn slowly (one turn per `gearTurnMs`);
 * - hammer: its arm swings a hammer onto a very small anvil, at random gaps;
 * - dots:   a quiet "…". The dots light up one at a time.
 */
export const WORKING = {
  look: { x: 0.35, y: 0.7 },
  /** The eyes look at the anvil during the hammer animation. */
  hammerLook: { x: -0.8, y: 0.6 },
  gearTurnMs: 6000,
  hammerGapMinMs: 1800,
  hammerGapMaxMs: 3600,
  /** Hammer phases: raise, strike, rest on the anvil, lift back. */
  hammerRaiseMs: 260,
  hammerSmashMs: 70,
  hammerRestMs: 160,
  hammerReturnMs: 420,
  dotStepMs: 1400,
} as const;

export type WorkingAnimation = 'gears' | 'hammer' | 'dots' | 'none';

/** One-time reactions: short, then calm again. (Rule M5.) */
export const REACTION = {
  cheer: { hops: 1, hopMs: 420, height: 16 },
  alarm: { hops: 2, hopMs: 260, height: 12 },
  markMs: 1200,
  /** Fast frames only while something moves, and for this time after. */
  activeTailMs: 600,
} as const;

/** Frame rates: the window draws only as often as the motion needs. (Rule M7.) */
export const FPS = {
  active: 60,
  calm: 15,
  asleep: 6,
} as const;

/** Mascot settings in config.json (`mascot` section). */
export interface MascotConfig {
  /** The mascot flies on when you release it during a fast move. */
  throwable: boolean;
  /** The mascot sleeps after this time without agent events and without your touch. 0 = never. */
  sleepAfterSeconds: number;
  /** The interval of the small reminder hop while an agent waits for you. 0 = never. */
  remindEveryMinutes: number;
  /** The maximum number of reminder hops per wait. */
  maxReminders: number;
  /** 'auto' uses the "reduce motion"/"show animations" setting of the operating system. */
  reduceMotion: 'auto' | 'always' | 'never';
  /** The animation while an agent works: 'gears', 'hammer', 'dots' or 'none'. */
  workingAnimation: WorkingAnimation;
}

export const MASCOT_DEFAULTS: MascotConfig = {
  throwable: true,
  sleepAfterSeconds: 90,
  remindEveryMinutes: 5,
  maxReminders: 3,
  reduceMotion: 'auto',
  workingAnimation: 'hammer',
};
