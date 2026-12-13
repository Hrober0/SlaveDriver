// The mascot's motion rules as numbers. Each value implements a rule in RULES.md ("Mascot
// behaviour"); change the rule there first, then the number here.

/** How the mascot moves when nothing is happening. Calm by default: it lives next to your work. */
export const IDLE = {
  /** Breathing instead of bobbing: one slow, tiny squash cycle. (Rule M2: loops are slow and small.) */
  breathPeriodMs: 4200,
  breathAmount: 0.018,
  /** Blinks: random gaps, never a rhythm. (Rule M3.) */
  blinkGapMinMs: 4000,
  blinkGapMaxMs: 10000,
  blinkMs: 120,
  doubleBlinkChance: 0.15,
  /** Now and then it glances around for a moment. (Rule M3: rare, short, random.) */
  glanceGapMinMs: 25000,
  glanceGapMaxMs: 70000,
  glanceMs: 1400,
} as const;

/** Asleep: after a while without anything happening. (Rule M4.) */
export const SLEEP = {
  breathPeriodMs: 6500,
  breathAmount: 0.03,
  /** A faint "z" drifts up once per this long. */
  zEveryMs: 5000,
  zRiseMs: 3000,
} as const;

/**
 * While an agent works, the mascot keeps its eyes on the work and shows it (Rule M9), in one of
 * these styles (config.json `mascot.workingAnimation`):
 * - gears:  two small gears above its head turning slowly (one turn per `gearTurnMs`);
 * - hammer: it swings a hammer with its arm onto a tiny anvil now and then, at random gaps;
 * - dots:   a quiet "…" whose dots light up one at a time.
 */
export const WORKING = {
  look: { x: 0.35, y: 0.7 },
  /** Eyes on the anvil while hammering. */
  hammerLook: { x: -0.8, y: 0.6 },
  gearTurnMs: 6000,
  hammerGapMinMs: 1800,
  hammerGapMaxMs: 3600,
  /** Raise, smash, rest on the anvil, lift back. */
  hammerRaiseMs: 260,
  hammerSmashMs: 70,
  hammerRestMs: 160,
  hammerReturnMs: 420,
  dotStepMs: 1400,
} as const;

export type WorkingAnimation = 'gears' | 'hammer' | 'dots' | 'none';

/** One-shot reactions: short, then back to calm. (Rule M5.) */
export const REACTION = {
  cheer: { hops: 1, hopMs: 420, height: 16 },
  alarm: { hops: 2, hopMs: 260, height: 12 },
  markMs: 1200,
  /** Fast frames only while something is actually moving, plus this tail. */
  activeTailMs: 600,
} as const;

/** Frame rates: draw only as often as the motion needs. (Rule M7.) */
export const FPS = {
  active: 60,
  calm: 15,
  asleep: 6,
} as const;

/** Mascot settings in config.json (`mascot` section). */
export interface MascotConfig {
  /** Fling the mascot when you let go of it mid-swing. */
  throwable: boolean;
  /** Fall asleep after this long without agent news or you touching it; 0 = never. */
  sleepAfterSeconds: number;
  /** While an agent waits for you, a small reminder hop this often; 0 = never. */
  remindEveryMinutes: number;
  /** Reminder hops per wait, at most. */
  maxReminders: number;
  /** 'auto' follows the OS "reduce motion"/"show animations" setting. */
  reduceMotion: 'auto' | 'always' | 'never';
  /** What it shows while an agent works: 'gears', 'hammer', 'dots' or 'none'. */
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
