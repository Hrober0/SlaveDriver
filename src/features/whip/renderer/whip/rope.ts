import { distance, type Point } from '../../../../shared/geometry';
import type { WhipConfig } from '../../../../shared/types';

export const PHYSICS_HZ = 240;           // fixed physics rate
export const PHYSICS_DT = 1 / PHYSICS_HZ;

const MAX_BACKLOG_S = 0.05;              // never simulate more than this per frame (after a stall)
const TELEPORT_PX = 600;                 // cursor jumps further than this (display change) reset the rope
const REST_DIR: Point = { x: 0.35, y: -0.94 };

// Hand: follows the cursor through a critically damped spring instead of jumping to each sample.
// Cursor samples arrive in uneven bursts (timer + IPC jitter, frame drops); fed straight in, every
// burst kicked the handle and the lash turned that into fake cracks. ~11 ms of lag smooths it out.
const HAND_OMEGA = 90;                   // rad/s
const HAND_MAX_SPEED = 7000;             // px/s; a stalled frame catches up over a few frames
// A lash point can't outrun this (px/s). Real whips peak around 10-20x hand speed; past this the
// solver was only amplifying its own corrections ("exploding" tips after a sudden stop).
const MAX_POINT_SPEED = 9000;

// Intent: a crack needs a flick, i.e. the hand reversing direction (out and back) quickly.
// Moving the cursor somewhere and stopping is not a flick, however fast it was.
const FLICK_MIN_HAND_SPEED = 450;        // px/s; slower motion doesn't count as either direction
const FLICK_TURN_COS = -0.35;            // directions at least ~110 degrees apart
const FLICK_LOOKBACK_S = 0.3;            // the two directions within this time
const FLICK_HOLD_S = 0.3;                // the lash may crack this long after the turn
const DIR_SAMPLE_S = 0.02;

export interface RopePoint extends Point {
  /** Position at the previous physics step (Verlet). */
  px: number;
  py: number;
}

/**
 * Called after every physics step with the tip, its speed in px/s (averaged over two steps, so one
 * solver hiccup is not a crack) and whether the hand just flicked (see FLICK_*).
 */
export type TipListener = (tip: RopePoint, speed: number, flick: boolean) => void;

/**
 * Verlet-simulated whip: a rigid handle held at the cursor plus a tapered, stiff-to-floppy lash.
 * Pure simulation; drawing and hit handling live elsewhere.
 */
export class WhipRope {
  private pts: RopePoint[] = [];
  private hand: Point | null = null;     // smoothed hand position
  private handVel: Point = { x: 0, y: 0 };
  private cursor: Point | null = null;   // latest cursor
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
    // Display jump: teleport the whip instead of slinging it across the screen.
    if (this.cursor && this.hand && distance(p, this.cursor) > TELEPORT_PX) this.pts = [];
    this.cursor = p;
    if (!this.pts.length) this.init(p);
  }

  /** Advances the simulation by `frameMs` in fixed steps, sweeping the hand toward the cursor. */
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

  /** Critically damped spring toward the cursor (semi-implicit Euler), speed-capped. */
  private followCursor(cursor: Point): void {
    const h = this.hand!, v = this.handVel, w = HAND_OMEGA;
    v.x += (w * w * (cursor.x - h.x) - 2 * w * v.x) * PHYSICS_DT;
    v.y += (w * w * (cursor.y - h.y) - 2 * w * v.y) * PHYSICS_DT;
    const sp = Math.hypot(v.x, v.y);
    if (sp > HAND_MAX_SPEED) { v.x *= HAND_MAX_SPEED / sp; v.y *= HAND_MAX_SPEED / sp; }
    h.x += v.x * PHYSICS_DT;
    h.y += v.y * PHYSICS_DT;
  }

  /** Notes when the hand reverses direction quickly: that is what a crack needs. */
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

  /** The handle tilts in the direction the hand moves, then springs back to upright-ish. */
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

  /** Handle points are kinematic (rigid stick held by the hand). */
  private moveHandle(handPos: Point, w: WhipConfig): void {
    for (let i = 0; i <= w.handleSegments; i++) {
      const p = this.pts[i];
      p.px = p.x; p.py = p.y;
      p.x = handPos.x + this.handleDir.x * w.segmentLength * i;
      p.y = handPos.y + this.handleDir.y * w.segmentLength * i;
    }
  }

  /** Verlet integrate the lash with linear damping + quadratic air drag. */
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
   * Bending stiffness, tapered: stiff near the handle, floppy at the tip. This is what makes the
   * loop roll down the lash and accelerate into a crack instead of flopping like a noodle.
   */
  private applyStiffness(w: WhipConfig): void {
    const pts = this.pts;
    const H = w.handleSegments;
    const n = pts.length;
    {
      // The first lash segment wants to continue the handle's direction.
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

  /** Length constraints. Thick base is heavy, thin tip is light (taper => tip speed amplification). */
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
