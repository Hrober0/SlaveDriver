import { Menu, screen, type BrowserWindow, type Rectangle } from 'electron';
import { distance, type Point } from '../../shared/geometry';
import type { AgentAlert, AgentInfo } from '../../shared/agent-protocol';
import { commandMenu } from '../../core/command-menu';
import type { Feature, FeatureContext } from '../../core/feature';
import { createFeatureWindow } from '../../core/feature-window';
import { onIpc } from '../../core/ipc';
import {
  MASCOT_CH, type BadgesMsg, type DragMsg, type MascotLayout, type MascotModelMsg, type MotionMsg,
  type ReactMsg,
} from './protocol';
import { MASCOT_DEFAULTS, type MascotConfig } from './behavior';


// Window sizes. The center of the mascot is at `anchor` in the window.
const COMPACT = { w: 150, h: 140, ax: 75, ay: 80 };
const TICK_MS = 16;
const CLICK_SLOP_PX = 5;
const FLING_MIN_SPEED = 1100;  // px/s at release
const FLING_FRICTION = 3.2;    // 1/s
const EDGE_MARGIN = 30;
const HIDDEN_KEY = 'mascotHidden';
/** A command with this priority or higher is "urgent". Urgent commands show at the top of the mascot menu. */
const URGENT_PRIORITY = 100;

const MASCOT_MENU = [
  'palette.open', '-', 'whip.toggle', 'mascot.poke', 'mascot.home', '-',
  'agents.markAllRead', 'agents.mute', '-', 'help.show', 'mascot.toggle',
];

export const mascotFeature: Feature = {
  id: 'mascot',
  title: 'Interactive mascot',
  description: 'Always-visible mascot: drag it around, click it for commands, it tells you when agents need you.',
  enabledByDefault: true,
  configDefaults: { ...MASCOT_DEFAULTS },
  activate(ctx) {
    new MascotWindowController(ctx);
  },
};

interface Press {
  cursor: Point;
  grab: Point;     // cursor minus pos at the press
  dragging: boolean;
}

class MascotWindowController {
  private win: BrowserWindow | null = null;
  private pos: Point;
  private hidden: boolean;
  private press: Press | null = null;
  private timer: NodeJS.Timeout | null = null;
  private vel: Point = { x: 0, y: 0 };
  private lastTick = 0;
  private lastCursor: Point = { x: 0, y: 0 };
  private flinging = false;
  private readonly layoutNow: MascotLayout = { anchor: { x: COMPACT.ax, y: COMPACT.ay }, width: COMPACT.w, height: COMPACT.h };
  private badges: BadgesMsg = { waiting: 0, done: 0, working: 0 };

  constructor(private readonly ctx: FeatureContext) {
    this.pos = ctx.mascot.position;
    this.hidden = !!ctx.state.get<boolean>(HIDDEN_KEY);
    const s = ctx.subscriptions;
    s.add(() => this.destroy());
    this.registerCommands();
    this.bindIpc();

    s.add(ctx.bus.on('mascot:changed', (m) => {
      if (this.press?.dragging || this.flinging) return;   // this window moves the mascot now
      this.pos = m.to;
      this.layout();
      this.send(MASCOT_CH.model, this.modelMsg());
    }));
    s.add(ctx.bus.on('agents:alert', (a) => this.onAlert(a)));
    s.add(ctx.bus.on('config:changed', () => this.send(MASCOT_CH.settings, this.cfg)));
    s.add(ctx.bus.on('agents:changed', (list) => this.onAgents(list)));
    if (!this.hidden) this.create();
  }

  private get cfg(): MascotConfig {
    return this.ctx.config.section<MascotConfig>('mascot');
  }

  // ---- window ---------------------------------------------------------------------------------

  private create(): void {
    if (this.win && !this.win.isDestroyed()) return;
    const win = createFeatureWindow({
      page: 'mascot.html',
      bounds: () => this.bounds(),
      placer: this.ctx.platform.windows,
      focusable: false,
      animate: true,
    });
    this.win = win;
    // The window is larger than the mascot. Its empty part lets clicks through to the windows
    // below. The page reports when the pointer is over the mascot (MASCOT_CH.hit).
    this.setClickThrough(true);
    win.once('ready-to-show', () => { if (!win.isDestroyed()) win.showInactive(); });
    win.on('closed', () => { if (this.win === win) this.win = null; });
  }

  /** Sets click-through for the empty part of the window. Only on platforms that still see the pointer there. */
  private setClickThrough(on: boolean): void {
    if (!this.ctx.platform.windows.forwardsPointer || !this.win || this.win.isDestroyed()) return;
    if (!on || this.press) this.win.setIgnoreMouseEvents(false);
    else this.win.setIgnoreMouseEvents(true, { forward: true });
  }

  private destroy(): void {
    this.stopTimer();
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
    this.ctx.mascot.held = false;
  }

  private send(channel: string, payload: unknown): void {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, payload);
  }

  private setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.ctx.state.set(HIDDEN_KEY, hidden);
    if (hidden) this.destroy();
    else this.create();
    this.ctx.bus.emit('commands:changed');
  }

  private bounds(): Rectangle {
    return { x: Math.round(this.pos.x - COMPACT.ax), y: Math.round(this.pos.y - COMPACT.ay), width: COMPACT.w, height: COMPACT.h };
  }

  /** Moves the window to the current position. */
  private layout(): void {
    if (this.win && !this.win.isDestroyed()) this.ctx.platform.windows.move(this.win, this.bounds());
  }

  private modelMsg(): MascotModelMsg {
    const b = this.win && !this.win.isDestroyed() ? this.win.getBounds() : { x: 0, y: 0 };
    return { mascot: this.ctx.mascot.state, origin: { x: b.x, y: b.y } };
  }

  /** Keeps the center of the mascot in the work area of a display. */
  private clampToScreen(p: Point): Point {
    const wa = screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }).workArea;
    return {
      x: Math.min(Math.max(p.x, wa.x + EDGE_MARGIN), wa.x + wa.width - EDGE_MARGIN),
      y: Math.min(Math.max(p.y, wa.y + EDGE_MARGIN), wa.y + wa.height - EDGE_MARGIN),
    };
  }

  // ---- drag, click, fling ---------------------------------------------------------------------

  private bindIpc(): void {
    const s = this.ctx.subscriptions;
    const fromMe = (e: Electron.IpcMainEvent) => !!this.win && !this.win.isDestroyed() && e.sender === this.win.webContents;
    s.add(onIpc(MASCOT_CH.ready, (e) => {
      if (!fromMe(e)) return;
      this.send(MASCOT_CH.layout, this.layoutNow);
      this.send(MASCOT_CH.model, this.modelMsg());
      this.send(MASCOT_CH.badges, this.badges);
      this.send(MASCOT_CH.settings, this.cfg);
    }));
    s.add(onIpc(MASCOT_CH.press, (e) => { if (fromMe(e)) this.onPress(); }));
    s.add(onIpc(MASCOT_CH.release, (e) => { if (fromMe(e)) this.onRelease(); }));
    s.add(onIpc(MASCOT_CH.menu, (e) => { if (fromMe(e)) this.popupMenu(); }));
    // Some operating systems (Wayland) hide the pointer from the app outside its own windows. There,
    // the window reports the pointer position while it holds the pointer capture.
    s.add(onIpc<boolean>(MASCOT_CH.hit, (e, over) => { if (fromMe(e)) this.setClickThrough(!over); }));
    s.add(onIpc<Point>(MASCOT_CH.pointer, (e, p) => {
      if (fromMe(e) && this.press && Number.isFinite(p?.x) && Number.isFinite(p?.y)) this.ctx.platform.cursor.hint(p);
    }));
  }

  private onPress(): void {
    if (this.flinging) this.stopFling();
    const c = this.ctx.locateCursor();
    this.press = { cursor: c, grab: { x: c.x - this.pos.x, y: c.y - this.pos.y }, dragging: false };
    this.vel = { x: 0, y: 0 };
    this.lastCursor = c;
    this.lastTick = Date.now();
    this.startTimer(() => this.dragTick());
  }

  private dragTick(): void {
    const p = this.press;
    if (!p) return;
    const c = this.ctx.locateCursor();
    const now = Date.now();
    const dt = Math.max(1, now - this.lastTick) / 1000;
    this.lastTick = now;
    if (!p.dragging) {
      if (distance(c, p.cursor) < CLICK_SLOP_PX) return;
      p.dragging = true;
      this.ctx.mascot.held = true;
      // The user picks the mascot up by the neck. The mascot hangs from the cursor, not from the grab point.
      p.grab = { x: 0, y: -COMPACT.ay + 52 };
      this.send(MASCOT_CH.drag, { active: true } satisfies DragMsg);
    }
    // Smoothed velocity for the swing while it hangs and for the throw.
    const k = 0.35;
    this.vel = {
      x: this.vel.x * (1 - k) + ((c.x - this.lastCursor.x) / dt) * k,
      y: this.vel.y * (1 - k) + ((c.y - this.lastCursor.y) / dt) * k,
    };
    this.lastCursor = c;
    this.pos = { x: c.x - p.grab.x, y: c.y - p.grab.y };
    this.layout();
    this.send(MASCOT_CH.motion, { vx: this.vel.x, vy: this.vel.y } satisfies MotionMsg);
    // Tell the overlays the position. A hit on the carried mascot is possible, but it cannot hop.
    this.ctx.mascot.place(this.pos, false);
  }

  private onRelease(): void {
    const p = this.press;
    this.press = null;
    this.stopTimer();
    if (!p) return;
    if (!p.dragging) {
      this.openPalette();
      return;
    }
    const speed = Math.hypot(this.vel.x, this.vel.y);
    if (this.cfg.throwable && speed > FLING_MIN_SPEED) this.startFling();
    else this.land(speed);
  }

  private startFling(): void {
    this.flinging = true;
    this.lastTick = Date.now();
    const started = this.lastTick;
    this.startTimer(() => {
      const now = Date.now();
      const dt = Math.max(1, now - this.lastTick) / 1000;
      this.lastTick = now;
      const decay = Math.exp(-FLING_FRICTION * dt);
      this.vel = { x: this.vel.x * decay, y: this.vel.y * decay + 500 * dt };  // a small gravity
      const next = { x: this.pos.x + this.vel.x * dt, y: this.pos.y + this.vel.y * dt };
      const clamped = this.clampToScreen(next);
      if (clamped.x !== next.x) { this.vel.x *= -0.55; this.send(MASCOT_CH.react, { kind: 'bump', side: 'x' } satisfies ReactMsg); }
      if (clamped.y !== next.y) {
        this.vel.y *= -0.45;
        this.vel.x *= 0.8;
        this.send(MASCOT_CH.react, { kind: 'bump', side: 'y' } satisfies ReactMsg);
      }
      this.pos = clamped;
      this.layout();
      this.send(MASCOT_CH.motion, { vx: this.vel.x, vy: this.vel.y } satisfies MotionMsg);
      const speed = Math.hypot(this.vel.x, this.vel.y);
      if (speed < 120 || now - started > 1600) this.stopFling(speed);
    });
  }

  private stopFling(speed = 0): void {
    this.flinging = false;
    this.stopTimer();
    this.land(speed);
  }

  private land(speed: number): void {
    this.pos = this.clampToScreen(this.pos);
    this.ctx.mascot.held = false;
    this.layout();
    this.ctx.mascot.place(this.pos, true);
    this.send(MASCOT_CH.model, this.modelMsg());
    this.send(MASCOT_CH.drag, { active: false } satisfies DragMsg);
    this.send(MASCOT_CH.react, { kind: 'land', impact: Math.min(1, speed / 2500) } satisfies ReactMsg);
  }

  private startTimer(fn: () => void): void {
    this.stopTimer();
    this.timer = setInterval(fn, TICK_MS);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  // ---- menus ----------------------------------------------------------------------------------

  private openPalette(): void {
    const b = this.win && !this.win.isDestroyed() ? this.win.getBounds() : null;
    const near = b && { x: this.pos.x - 40, y: this.pos.y - 40, width: 80, height: 80 };
    this.ctx.commands.run('palette.open', { near });
  }

  private popupMenu(): void {
    const { commands } = this.ctx;
    const urgent = commands.views()
      .filter((v) => (v.priority ?? 0) >= URGENT_PRIORITY)
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
      .slice(0, 6)
      .map((v) => v.id);
    const items = commandMenu(commands, [...urgent, '-', ...MASCOT_MENU]);
    if (!items.length) return;
    Menu.buildFromTemplate(items).popup(this.win && !this.win.isDestroyed() ? { window: this.win } : {});
  }

  // ---- agents ---------------------------------------------------------------------------------

  private onAgents(list: AgentInfo[]): void {
    this.badges = {
      waiting: list.filter((a) => a.status === 'waiting' && a.unread).length,
      done: list.filter((a) => a.status === 'done' && a.unread).length,
      working: list.filter((a) => a.status === 'working').length,
    };
    this.send(MASCOT_CH.badges, this.badges);
  }

  private onAlert({ kind }: AgentAlert): void {
    this.send(MASCOT_CH.react, { kind: kind === 'done' ? 'cheer' : 'alarm' } satisfies ReactMsg);
  }

  // ---- commands -------------------------------------------------------------------------------

  private registerCommands(): void {
    const { commands, mascot, locateCursor, words } = this.ctx;
    const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    this.ctx.subscriptions.add(commands.register(
      {
        id: 'mascot.toggle',
        title: 'Show mascot',
        keywords: ['hide', 'buddy', 'pet'],
        checked: () => !this.hidden,
        run: () => this.setHidden(!this.hidden),
      },
      {
        id: 'mascot.summon',
        title: 'Mascot: come here',
        detail: 'Moves the mascot next to the mouse pointer',
        keywords: ['summon', 'find'],
        run: () => {
          if (this.hidden) this.setHidden(false);
          const c = locateCursor();
          mascot.place(this.clampToScreen({ x: c.x + 60, y: c.y }));
          this.send(MASCOT_CH.react, { kind: 'land', impact: 0.4 } satisfies ReactMsg);
        },
      },
      {
        id: 'mascot.home',
        title: 'Mascot: go back to the agent area',
        run: () => mascot.respawn(),
      },
      {
        id: 'mascot.poke',
        title: 'Mascot: say something',
        keywords: ['poke', 'talk', 'complain'],
        run: () => {
          const text = `${pick(words.words.first)} ${pick(words.words.second)}`.trim();
          this.ctx.bus.emit('notify', { title: 'Mascot says', text: text.toUpperCase() });
          this.send(MASCOT_CH.react, { kind: 'alarm' } satisfies ReactMsg);
        },
      },
    ));
  }
}
