import { inRect, segmentDistance, type Point, type Rect } from '../../../shared/geometry';
import type { Config } from '../../../shared/types';
import { MASCOT_HIT_RADIUS, type MascotPose } from '../../../shared/critter';
import type { RopePoint } from './whip/rope';

const CRACK_COOLDOWN_MS = 150;
/** After a crack, the tip must slow below this fraction of crackSpeed. Only then can it crack again. */
const CRACK_REARM = 0.5;

export interface HitJudgeEvents {
  /** A crack occurred: the tip broke the "sound barrier". `power` is 1..2. */
  crack(at: Point, power: number, speed: number): void;
  /** A hit occurred. `at` is the position for the reaction. */
  hit(at: Point, speed: number, onMascot: boolean): void;
}

export interface Arena {
  config: Config;
  agentArea: Rect | null;
  mascot: MascotPose | null;
}

/** Uses the motion of the tip to find each crack and each hit on the mascot (or the agent area). */
export class HitJudge {
  private lastHit = 0;
  private lastCrack = 0;
  private armed = true;

  constructor(private readonly events: HitJudgeEvents) {}

  /**
   * @param flick true if a flick just occurred (the hand changed direction quickly). A crack and a
   *   hit need a flick. A fast cursor move with a stop also swings the lash hard, but it is not a flick.
   */
  judge(tip: RopePoint, speed: number, flick: boolean, arena: Arena, now: number): void {
    const { config: cfg, agentArea, mascot } = arena;

    // One crack per swing. The judge arms again only after the tip slows down.
    if (speed < cfg.crackSpeed * CRACK_REARM) this.armed = true;
    if (flick && this.armed && speed > cfg.crackSpeed && now - this.lastCrack > CRACK_COOLDOWN_MS) {
      this.lastCrack = now;
      this.armed = false;
      this.events.crack(tip, Math.min(2, speed / cfg.crackSpeed), speed);
    }

    if (!flick || !agentArea || speed < cfg.hitSpeed || now - this.lastHit < cfg.hitCooldownMs) return;
    if (cfg.whipTheMascot) {
      // Only the tip counts. The check uses the full path of the tip in this step. Thus a fast tip
      // cannot pass through the mascot between two steps.
      const prev = { x: tip.px, y: tip.py };
      if (mascot && mascot.state === 'idle' && segmentDistance(prev, tip, mascot) < MASCOT_HIT_RADIUS) {
        this.lastHit = now;
        this.events.hit({ x: mascot.x, y: mascot.y - 40 }, speed, true);
      }
    } else if (inRect(tip, agentArea)) {
      this.lastHit = now;
      this.events.hit({ x: tip.x, y: tip.y }, speed, false);
    }
  }
}
