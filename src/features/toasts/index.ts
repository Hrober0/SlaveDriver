import { screen, type BrowserWindow, type Rectangle } from 'electron';
import type { AgentAlert, AgentInfo } from '../../shared/agent-protocol';
import type { Point } from '../../shared/geometry';
import type { Notice } from '../../core/event-bus';
import type { Feature, FeatureContext } from '../../core/feature';
import { createFeatureWindow } from '../../core/feature-window';
import { onIpc } from '../../core/ipc';
import { TOAST_CH, type ToastLayout, type ToastMsg, type ToastTone } from './protocol';

export interface ToastsConfig {
  /** 'mascot': stack next to the mascot (corner when the mascot is off), or a fixed corner. */
  position: 'mascot' | 'bottom-right' | 'top-right' | 'bottom-left' | 'top-left';
  /** Seconds a "finished" toast stays; 0 = until handled. */
  doneSeconds: number;
  /** Seconds a question / permission toast stays; 0 = until handled (or answered elsewhere). */
  questionSeconds: number;
  infoSeconds: number;
  /** Most toasts shown at once; the oldest goes first. */
  max: number;
  sound: boolean;
}

const WIDTH = 380;
const MAX_HEIGHT = 640;
const MASCOT_GAP_ABOVE = 58;   // from the mascot's center to the stack's bottom edge
const MASCOT_GAP_BELOW = 48;
const MARGIN = 12;

const SOURCE_NAMES: Record<string, string> = { 'claude-code': 'Claude Code', codex: 'Codex', slavedriver: 'SlaveDriver' };
const APP_NAMES: Record<string, string> = {
  vscode: 'VS Code', 'vscode-insiders': 'VS Code Insiders', cursor: 'Cursor', windsurf: 'Windsurf', terminal: 'Terminal',
};

/**
 * Stackable dark toasts for agent news and app notices. They slide in next to the mascot (or in
 * a corner), newest closest to it; agent toasts have an "Open" button that jumps to that agent.
 */
export const toastsFeature: Feature = {
  id: 'toasts',
  title: 'Toast notifications',
  description: 'Stacked notifications next to the mascot; click one to open that agent.',
  enabledByDefault: true,
  configDefaults: {
    position: 'mascot',
    doneSeconds: 20,
    questionSeconds: 0,
    infoSeconds: 7,
    max: 5,
    sound: true,
  } satisfies ToastsConfig,
  activate(ctx) {
    new ToastController(ctx);
  },
};

interface Live {
  msg: ToastMsg;
  agentId?: string;
  closing: boolean;
}

class ToastController {
  private win: BrowserWindow | null = null;
  private ready = false;
  private queue: ToastMsg[] = [];
  private live = new Map<string, Live>();
  private seq = 0;
  private height = 0;
  private side: ToastLayout['side'] = 'above';

  constructor(private readonly ctx: FeatureContext) {
    const s = ctx.subscriptions;
    s.add(() => { if (this.win && !this.win.isDestroyed()) this.win.destroy(); });
    s.add(ctx.bus.on('agents:alert', (a) => this.onAlert(a)));
    s.add(ctx.bus.on('agents:changed', (list) => this.onAgents(list)));
    s.add(ctx.bus.on('notify', (n) => this.onNotice(n)));
    s.add(ctx.bus.on('mascot:changed', () => this.place()));
    s.add(ctx.bus.on('features:changed', () => this.place()));
    this.bindIpc();
    s.add(ctx.commands.register({
      id: 'toasts.dismissAll',
      title: 'Dismiss all notifications',
      keywords: ['clear', 'toasts', 'close'],
      visible: () => this.live.size > 0,
      run: () => { for (const id of this.live.keys()) this.dismiss(id); },
    }));
  }

  private get cfg(): ToastsConfig {
    return this.ctx.config.section<ToastsConfig>('toasts');
  }

  // ---- sources ---------------------------------------------------------------------------------

  private onAlert({ agent, kind }: AgentAlert): void {
    // One toast per agent: a newer event replaces the older toast.
    for (const [id, t] of this.live) if (t.agentId === agent.id) this.dismiss(id);
    const tone: ToastTone = kind;
    const what = kind === 'done' ? 'Finished' : kind === 'question' ? 'Has a question' : 'Needs your permission';
    const source = [SOURCE_NAMES[agent.source] ?? agent.source, APP_NAMES[agent.host?.app ?? '']].filter(Boolean).join(' · ');
    const seconds = kind === 'done' ? this.cfg.doneSeconds : this.cfg.questionSeconds;
    this.add({
      tone,
      title: `${agent.title} · ${what}`,
      source,
      text: agent.message || (kind === 'done' ? 'All done.' : 'Waiting for you.'),
      action: agent.host?.app && agent.host.app !== 'terminal' ? 'Open' : undefined,
      durationMs: seconds * 1000,
      sound: this.cfg.sound,
    }, agent.id);
  }

  private onNotice(n: Notice): void {
    this.add({ tone: n.tone ?? 'info', title: n.title, text: n.text, durationMs: this.cfg.infoSeconds * 1000, sound: false });
  }

  /** The agent was handled elsewhere (opened, answered, read): its toast goes away. */
  private onAgents(list: AgentInfo[]): void {
    for (const [id, t] of this.live) {
      if (t.agentId && !list.some((a) => a.id === t.agentId && a.unread)) this.dismiss(id);
    }
  }

  // ---- stack -----------------------------------------------------------------------------------

  private add(m: Omit<ToastMsg, 'id'>, agentId?: string): void {
    const msg: ToastMsg = { ...m, id: `t${++this.seq}` };
    this.live.set(msg.id, { msg, agentId, closing: false });
    const open = [...this.live.entries()].filter(([, t]) => !t.closing);
    for (const [id] of open.slice(0, Math.max(0, open.length - Math.max(1, this.cfg.max)))) this.dismiss(id);
    this.ensureWindow();
    if (this.ready) this.send(TOAST_CH.show, msg);
    else this.queue.push(msg);
  }

  private dismiss(id: string): void {
    const t = this.live.get(id);
    if (!t || t.closing) return;
    t.closing = true;
    this.send(TOAST_CH.dismiss, id);
  }

  private bindIpc(): void {
    const s = this.ctx.subscriptions;
    const mine = (e: Electron.IpcMainEvent) => !!this.win && !this.win.isDestroyed() && e.sender === this.win.webContents;
    s.add(onIpc(TOAST_CH.ready, (e) => {
      if (!mine(e)) return;
      this.ready = true;
      this.send(TOAST_CH.layout, { side: this.side } satisfies ToastLayout);
      for (const m of this.queue.splice(0)) this.send(TOAST_CH.show, m);
    }));
    s.add(onIpc<number>(TOAST_CH.height, (e, h) => {
      if (!mine(e)) return;
      this.height = Math.min(MAX_HEIGHT, Math.max(0, Math.ceil(h)));
      this.place();
    }));
    s.add(onIpc<string>(TOAST_CH.action, (e, id) => {
      if (!mine(e)) return;
      const t = this.live.get(id);
      this.dismiss(id);
      if (t?.agentId) this.ctx.commands.run(`agents.jump:${t.agentId}`);
    }));
    s.add(onIpc<string>(TOAST_CH.closed, (e, id) => {
      if (!mine(e)) return;
      this.live.delete(id);
      // Hidden once the last one has animated out.
      if (!this.live.size && this.win && !this.win.isDestroyed()) this.win.hide();
    }));
  }

  // ---- window ----------------------------------------------------------------------------------

  private ensureWindow(): void {
    if (this.win && !this.win.isDestroyed()) {
      if (!this.win.isVisible()) this.win.showInactive();
      return;
    }
    this.ready = false;
    const win = createFeatureWindow({
      page: 'toasts.html',
      bounds: () => this.bounds(),
      placer: this.ctx.platform.windows,
      focusable: false,
      animate: true,
    });
    win.once('ready-to-show', () => { if (!win.isDestroyed()) win.showInactive(); });
    win.on('closed', () => { if (this.win === win) { this.win = null; this.ready = false; } });
    this.win = win;
  }

  private send(ch: string, payload: unknown): void {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send(ch, payload);
  }

  /** Where the stack goes and which way it grows. */
  private bounds(): Rectangle {
    const h = Math.max(1, this.height);
    const pos = this.cfg.position;
    const nearMascot = pos === 'mascot' && this.ctx.isActive('mascot');
    const p: Point = nearMascot ? this.ctx.mascot.position : this.ctx.locateCursor();
    const wa = nearMascot
      ? screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }).workArea
      : screen.getPrimaryDisplay().workArea;
    let x: number, top: number;
    let side: ToastLayout['side'];
    if (nearMascot) {
      x = p.x - WIDTH / 2;
      // Above the mascot when there is room for a full stack, else below it.
      side = p.y - MASCOT_GAP_ABOVE - wa.y >= Math.min(MAX_HEIGHT, 360) ? 'above' : 'below';
      top = side === 'above' ? p.y - MASCOT_GAP_ABOVE - h : p.y + MASCOT_GAP_BELOW;
    } else {
      const corner = pos === 'mascot' ? 'bottom-right' : pos;
      x = corner.endsWith('right') ? wa.x + wa.width - WIDTH - MARGIN : wa.x + MARGIN;
      side = corner.startsWith('bottom') ? 'above' : 'below';
      top = side === 'above' ? wa.y + wa.height - MARGIN - h : wa.y + MARGIN;
    }
    if (side !== this.side) {
      this.side = side;
      this.send(TOAST_CH.layout, { side } satisfies ToastLayout);
    }
    x = Math.min(Math.max(x, wa.x + 4), wa.x + wa.width - WIDTH - 4);
    top = Math.min(Math.max(top, wa.y + 4), wa.y + wa.height - h - 4);
    return { x: Math.round(x), y: Math.round(top), width: WIDTH, height: h };
  }

  private place(): void {
    if (this.win && !this.win.isDestroyed()) this.ctx.platform.windows.move(this.win, this.bounds());
  }
}
