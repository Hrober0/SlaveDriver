import { screen } from 'electron';
import { distance, type Point } from '../shared/geometry';
import { MASCOT_HURT_MS, MASCOT_JUMP_MS } from '../shared/mascot-timing';
import type { SharedMascot } from '../shared/types';
import type { AgentArea } from './agent-area';
import type { EventBus } from './event-bus';
import type { StateStore } from './state-store';

// These margins keep the full sprite (and its hop) on the screen.
const MARGIN_X = 50;
const MARGIN_TOP = 70;
const MARGIN_BOTTOM = 50;
const MIN_HOP_PX = 180;
const SPOT_TRIES = 60;
const STATE_KEY = 'mascot';

/**
 * The position of the one mascot, in global screen coordinates. Each window that draws the mascot
 * (the mascot window, the overlays) uses this model. The model emits each change as 'mascot:changed'.
 */
export class MascotModel {
  private mascot: SharedMascot | null = null;
  /** The user holds the mascot. While it is held, a hit does not make it hop. */
  held = false;

  constructor(
    private readonly area: AgentArea,
    private readonly bus: EventBus,
    private readonly store: StateStore,
  ) {
    const saved = store.get<Point>(STATE_KEY);
    if (saved && this.onSomeDisplay(saved)) this.mascot = { from: saved, to: saved, hitAt: 0 };
  }

  get state(): SharedMascot {
    if (!this.mascot) this.respawn();
    return this.mascot!;
  }

  /** The point where the mascot rests (or the point that it moves to). */
  get position(): Point {
    return this.state.to;
  }

  /** Puts the mascot on a random point in the agent area. */
  respawn(): void {
    this.place(this.randomSpot());
  }

  /** Puts the mascot at `p` without animation (drag, summon). */
  place(p: Point, persist = true): void {
    this.mascot = { from: p, to: p, hitAt: 0 };
    if (persist) this.store.set(STATE_KEY, p);
    this.bus.emit('mascot:changed', this.mascot);
  }

  /** Starts the hurt animation and the hop. Returns false while the mascot is held or the animation of the previous hit runs. */
  hit(now = Date.now()): boolean {
    const m = this.mascot;
    if (!m || this.held || now - m.hitAt < MASCOT_HURT_MS + MASCOT_JUMP_MS) return false;
    this.mascot = { from: m.to, to: this.randomSpot(m.to), hitAt: now };
    this.store.set(STATE_KEY, this.mascot.to);
    this.bus.emit('mascot:changed', this.mascot);
    return true;
  }

  private onSomeDisplay(p: Point): boolean {
    return screen.getAllDisplays().some(({ bounds: b }) => p.x >= b.x + 20 && p.x <= b.x + b.width - 20
      && p.y >= b.y + 20 && p.y <= b.y + b.height - 20);
  }

  /**
   * Gives a random point in the agent area that is fully on a display. (A rectangle across displays
   * of different sizes can cover gaps that no screen shows.) Points far enough from `avoid` are preferred.
   */
  private randomSpot(avoid?: Point): Point {
    const r = this.area.rect;
    const displays = screen.getAllDisplays().map((d) => d.bounds);
    const visible = (p: Point) => displays.some((b) => p.x >= b.x + MARGIN_X && p.x <= b.x + b.width - MARGIN_X
      && p.y >= b.y + MARGIN_TOP && p.y <= b.y + b.height - MARGIN_BOTTOM);
    const minX = r.x + MARGIN_X;
    const maxX = Math.max(minX, r.x + r.width - MARGIN_X);
    const minY = r.y + MARGIN_TOP;
    const maxY = Math.max(minY, r.y + r.height - MARGIN_BOTTOM);

    let best: { p: Point; d: number } | null = null;
    for (let k = 0; k < SPOT_TRIES; k++) {
      const p = { x: minX + Math.random() * (maxX - minX), y: minY + Math.random() * (maxY - minY) };
      if (!visible(p)) continue;
      const d = avoid ? distance(p, avoid) : Infinity;
      if (d > MIN_HOP_PX) return p;
      if (!best || d > best.d) best = { p, d };
    }
    // No visible point found. Use the middle of the agent area.
    return best ? best.p : { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }
}
