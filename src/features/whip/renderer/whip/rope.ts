import { distance, type Point } from '../../../../shared/geometry';
import type { WhipConfig } from '../../../../shared/types';

export const PHYSICS_HZ = 240;           // fixed physics rate
export const PHYSICS_DT = 1 / PHYSICS_HZ;

const MAX_BACKLOG_S = 0.05;              // maximum simulated time per frame (after a stall)
const TELEPORT_PX = 600;                 // a longer cursor jump (display change) resets the rope
const REST_DIR: Point = { x: 0.35, y: -0.94 };

// Hand: the hand follows the cursor through a critically damped spring. It does not jump to each sample.
// Cursor samples arrive in uneven bursts (timer and IPC jitter, frame drops). Without the spring,
// each burst pushed the handle, and the lash changed that push into a false crack. A lag of
// about 11 ms makes the motion smooth.
const HAND_OMEGA = 90;                   // rad/s
const HAND_MAX_SPEED = 7000;             // px/s; after a stalled frame, the hand catches up over a few frames
// Maximum speed of a lash point (px/s). Real whips peak at about 10-20x hand speed. Above this
// value, the solver only amplified its own corrections ("exploding" tips after a sudden stop).
const MAX_POINT_SPEED = 9000;

// Intent: a crack needs a flick (the hand changes direction quickly, out and back).
// A cursor move with a stop is not a flick, also when the move is very fast.
const FLICK_MIN_HAND_SPEED = 450;        // px/s; slower motion does not count as a direction
const FLICK_TURN_COS = -0.35;            // the two directions are at least ~110 degrees apart
const FLICK_LOOKBACK_S = 0.3;            // the two directions occur within this time
const FLICK_HOLD_S = 0.3;                // a crack can occur until this time after the turn
const DIR_SAMPLE_S = 0.02;

export interface RopePoint extends Point {
  /** Position at the previous physics step (Verlet). */
  px: number;
  py: number;
}

/**
 * Called after each physics step. Arguments: the tip, the tip speed in px/s, and the flick state.
 * The speed is the average of two steps, so one solver error does not cause a crack.
 * `flick` is true if a flick just occurred (see FLICK_*).
 */
export type TipListener = (tip: RopePoint, speed: number, flick: boolean) => void;

/**
 * Verlet simulation of the whip: a rigid handle at the cursor and a tapered lash. The lash is stiff
 * near the handle and soft at the tip. This class only simulates. Other modules draw the whip and find hits.
 */
export class WhipRope {
  private pts: RopePoint[] = [];
  private hand: Point | null = null;     // smoothed hand position
  private handVel: Point = { x: 0, y: 0 };
  private cursor: Point | null = null;   // last cursor position
  private handleDir: Point = { ...REST_DIR };
  private acc = 0;
  private time = 0;                      // simulated seconds
  private dirs: Array<{ t: number; x: number; y: number }> = [];
  private lastDirAt = -1;
  private flickAt = -1e9;
  private lastTipSpeed = 0;

  constructor(private readonly config: () => WhipConfig) {}

  get points(): readonly RopePoint[] {
    return this.pts;
  }

  reset(): void {
    this.pts = [];
    this.hand = null;
    this.cursor = null;
    this.handVel = { x: 0, y: 0 };
    this.dirs = [];
    this.flickAt = -1e9;
    this.lastTipSpeed = 0;
  }

  moveTo(p: Point): void {
    // Display jump: move the whip to the new position at once. Do not swing it across the screen.
    if (this.cursor && this.hand && distance(p, this.cursor) > TELEPORT_PX) this.pts = [];
    this.cursor = p;
    if (!this.pts.length) this.init(p);
  }

  /** Advances the simulation by `frameMs` in fixed steps. Each step moves the hand toward the cursor. */
  simulate(frameMs: number, onTip: TipListener): void {
    const cursor = this.cursor;
    if (!cursor || !this.pts.length || !this.hand) return;
    this.acc = Math.min(this.acc + frameMs / 1000, MAX_BACKLOG_S);
    const steps = Math.floor(this.acc / PHYSICS_DT);
    if (!steps) return;
    this.acc -= steps * PHYSICS_DT;
    for (let s = 0; s < steps; s++) {
      this.time += PHYSICS_DT;
      this.followCursor(cursor);
      this.trackIntent();
      this.step(this.hand, this.handVel);
      const tip = this.pts[this.pts.length - 1];
      const raw = Math.hypot(tip.x - tip.px, tip.y - tip.py) / PHYSICS_DT;
      const speed = (raw + this.lastTipSpeed) / 2;
      this.lastTipSpeed = raw;
      onTip(tip, speed, this.time - this.flickAt < FLICK_HOLD_S);
    }
  }

  /** Moves the hand toward the cursor with a critically damped spring (semi-implicit Euler). The speed has a limit. */
  private followCursor(cursor: Point): void {
    const h = this.hand!, v = this.handVel, w = HAND_OMEGA;
    v.x += (w * w * (cursor.x - h.x) - 2 * w * v.x) * PHYSICS_DT;
    v.y += (w * w * (cursor.y - h.y) - 2 * w * v.y) * PHYSICS_DT;
    const sp = Math.hypot(v.x, v.y);
    if (sp > HAND_MAX_SPEED) { v.x *= HAND_MAX_SPEED / sp; v.y *= HAND_MAX_SPEED / sp; }
    h.x += v.x * PHYSICS_DT;
    h.y += v.y * PHYSICS_DT;
  }

  /** Records the time of each flick (the hand changes direction quickly). A crack needs a flick. */
  private trackIntent(): void {
    const now = this.time;
    if (now - this.lastDirAt < DIR_SAMPLE_S) return;
    this.lastDirAt = now;
    while (this.dirs.length && now - this.dirs[0].t > FLICK_LOOKBACK_S) this.dirs.shift();
    const v = this.handVel;
    const sp = Math.hypot(v.x, v.y);
    if (sp < FLICK_MIN_HAND_SPEED) return;
    const d = { t: now, x: v.x / sp, y: v.y / sp };
    if (this.dirs.some((o) => o.x * d.x + o.y * d.y < FLICK_TURN_COS)) this.flickAt = now;
    this.dirs.push(d);
  }

  private init(at: Point): void {
    const w = this.config();
    const L = w.segmentLength;
    this.hand = { ...at };
    this.handVel = { x: 0, y: 0 };
    this.pts = [];
    const hx = at.x + this.handleDir.x * L * w.handleSegments;
    const hy = at.y + this.handleDir.y * L * w.handleSegments;
    for (let i = 0; i <= w.segments; i++) {
      const onHandle = i <= w.handleSegments;
      const x = onHandle ? at.x + this.handleDir.x * L * i : hx;
      const y = onHandle ? at.y + this.handleDir.y * L * i : hy + (i - w.handleSegments) * L;
      this.pts.push({ x, y, px: x, py: y });
    }
  }

  private step(handPos: Point, handVel: Point): void {
    const w = this.config();
    this.tiltWrist(handVel);
    this.moveHandle(handPos, w);
    this.integrate(w);
    this.applyStiffness(w);
    this.applyLengthConstraints(w);
  }

  /** Tilts the handle in the direction of the hand motion. The handle then springs back to almost upright. */
  private tiltWrist(handVel: Point): void {
    const d = this.handleDir;
    let tx = REST_DIR.x + handVel.x * 0.0009;
    let ty = REST_DIR.y + handVel.y * 0.0009;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    d.x += (tx - d.x) * 0.08;
    d.y += (ty - d.y) * 0.08;
    const hl = Math.hypot(d.x, d.y) || 1;
    d.x /= hl; d.y /= hl;
  }

  /** Moves the handle points kinematically. The handle is a rigid stick in the hand. */
  private moveHandle(handPos: Point, w: WhipConfig): void {
    for (let i = 0; i <= w.handleSegments; i++) {
      const p = this.pts[i];
      p.px = p.x; p.py = p.y;
      p.x = handPos.x + this.handleDir.x * w.segmentLength * i;
      p.y = handPos.y + this.handleDir.y * w.segmentLength * i;
    }
  }

  /** Integrates the lash (Verlet) with linear damping and quadratic air drag. */
  private integrate(w: WhipConfig): void {
    const g = w.gravity * PHYSICS_DT * PHYSICS_DT;
    const maxStep = MAX_POINT_SPEED * PHYSICS_DT;
    for (let i = w.handleSegments + 1; i < this.pts.length; i++) {
      const p = this.pts[i];
      let vx = (p.x - p.px) * w.damping;
      let vy = (p.y - p.py) * w.damping;
      const v = Math.hypot(vx, vy);
      const f = Math.min(1 / (1 + w.drag * v), v > maxStep ? maxStep / v : 1);
      vx *= f; vy *= f;
      p.px = p.x; p.py = p.y;
      p.x += vx;
      p.y += vy + g;
    }
  }

  /**
   * Applies a tapered bending stiffness: stiff near the handle, soft at the tip. Because of this taper,
   * the loop rolls along the lash and accelerates into a crack. Without it, the lash only hangs loosely.
   */
  private applyStiffness(w: WhipConfig): void {
    const pts = this.pts;
    const H = w.handleSegments;
    const n = pts.length;
    {
      // The first lash segment tries to continue the direction of the handle.
      const a = pts[H - 1], b = pts[H], c = pts[H + 1];
      const s = w.stiffness * 1.5;
      c.x += (2 * b.x - a.x - c.x) * s;
      c.y += (2 * b.y - a.y - c.y) * s;
    }
    for (let i = H + 1; i < n - 1; i++) {
      const t = (i - H) / (n - 1 - H);
      const s = w.stiffness * (1 - t) * (1 - t) + 0.02;
      const a = pts[i - 1], b = pts[i], c = pts[i + 1];
      const mx = (a.x + c.x) / 2 - b.x;
      const my = (a.y + c.y) / 2 - b.y;
      b.x += mx * s; b.y += my * s;
      if (i - 1 > H) { a.x -= mx * s * 0.5; a.y -= my * s * 0.5; }
      c.x -= mx * s * 0.5; c.y -= my * s * 0.5;
    }
  }

  /** Applies the length constraints. The thick base is heavy and the thin tip is light. This taper amplifies the tip speed. */
  private applyLengthConstraints(w: WhipConfig): void {
    const pts = this.pts;
    const H = w.handleSegments;
    const n = pts.length;
    const L = w.segmentLength;
    const invMass = (i: number) => (i <= H ? 0 : 0.5 + 1.5 * ((i - H) / (n - 1 - H)));
    for (let it = 0; it < w.iterations; it++) {
      for (let i = H; i < n - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const wa = invMass(i), wb = invMass(i + 1);
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        const diff = (d - L) / d / (wa + wb);
        a.x += dx * diff * wa; a.y += dy * diff * wa;
        b.x -= dx * diff * wb; b.y -= dy * diff * wb;
      }
    }
  }
}
