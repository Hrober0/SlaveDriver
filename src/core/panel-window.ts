import { screen, type BrowserWindow, type Rectangle } from 'electron';
import type { Rect } from '../shared/geometry';
import { panelChannels, type PanelChannels } from '../shared/panel';
import type { CursorLocator, WindowPlacer } from '../platform/types';
import { DisposableStore, type Disposable } from './disposable';
import { createFeatureWindow } from './feature-window';
import { onIpc } from './ipc';

export interface PanelOptions {
  /** The prefix of the IPC channels and the page name: `sd:<id>:...`, `<id>.html`. */
  id: string;
  width: number;
  maxHeight: number;
  placer: WindowPlacer;
  locateCursor: CursorLocator;
}

const GAP = 16;
const CLEAR_TIMEOUT_MS = 200;
const BLUR_GRACE_MS = 150;

/**
 * A panel: a popup window that can get focus (palette, usage panel, ...). It opens and closes
 * without flashes (RULES.md U2). src/shared/panel.ts has the protocol. The panel closes when it
 * loses focus or when the page asks (Esc).
 */
export class PanelWindow<T> implements Disposable {
  readonly ch: PanelChannels;
  private win: BrowserWindow | null = null;
  private loaded = false;
  private pending: T | null = null;
  private state: 'hidden' | 'open' | 'closing' = 'hidden';
  private openedAt = 0;
  private bounds: Rectangle;
  private closeWaiters: Array<() => void> = [];
  private clearTimer: NodeJS.Timeout | null = null;
  private readonly subs = new DisposableStore();

  constructor(private readonly opts: PanelOptions) {
    this.ch = panelChannels(opts.id);
    this.bounds = { x: 0, y: 0, width: opts.width, height: 200 };
    const mine = (e: Electron.IpcMainEvent) => !!this.win && !this.win.isDestroyed() && e.sender === this.win.webContents;
    this.subs.add(onIpc(this.ch.ready, (e) => {
      if (!mine(e)) return;
      this.loaded = true;
      if (this.pending !== null) {
        const p = this.pending;
        this.pending = null;
        this.reveal(p);
      }
    }));
    this.subs.add(onIpc<number>(this.ch.painted, (e, h) => {
      if (!mine(e)) return;
      this.resize(h);
      this.win!.webContents.send(this.ch.sized);
    }));
    this.subs.add(onIpc<number>(this.ch.height, (e, h) => { if (mine(e)) this.resize(h); }));
    this.subs.add(onIpc(this.ch.cleared, (e) => { if (mine(e)) this.finishClose(); }));
    this.subs.add(onIpc(this.ch.dismiss, (e) => { if (mine(e)) void this.close(); }));
  }

  get isOpen(): boolean {
    return this.state === 'open';
  }

  /** Opens with `payload` next to `near` (or in the center of the display of the cursor). */
  open(payload: T, near: Rect | null = null): void {
    this.place(near);
    const win = this.ensureWindow();
    if (!this.loaded) {
      this.pending = payload;
      return;
    }
    void win;
    this.reveal(payload);
  }

  /** Opens the panel. If it is already open, closes it (shortcut pressed two times). */
  toggle(payload: T, near: Rect | null = null): void {
    if (this.state === 'open' && Date.now() - this.openedAt > 200) void this.close();
    else this.open(payload, near);
  }

  /**
   * Gives newer data to an open panel. If the page is not loaded, this replaces the payload (a
   * message sent now would be lost). Else, this sends the data on `channel`. After close, this does nothing.
   */
  update(channel: string, payload: T): void {
    if (this.pending !== null) this.pending = payload;
    else if (this.state === 'open') this.send(channel, payload);
  }

  send(channel: string, payload?: unknown): void {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, payload);
  }

  /** Clears the page. Then hides the window. The promise resolves when the window is hidden. */
  close(): Promise<void> {
    const win = this.win;
    if (!win || win.isDestroyed() || this.state === 'hidden') return Promise.resolve();
    const done = new Promise<void>((r) => this.closeWaiters.push(r));
    if (this.state !== 'closing') {
      this.state = 'closing';
      win.webContents.send(this.ch.close);
      this.clearTimer = setTimeout(() => this.finishClose(), CLEAR_TIMEOUT_MS);
    }
    return done;
  }

  dispose(): void {
    this.subs.dispose();
    if (this.clearTimer) clearTimeout(this.clearTimer);
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
    for (const r of this.closeWaiters.splice(0)) r();
  }

  private reveal(payload: T): void {
    const win = this.win;
    if (!win || win.isDestroyed()) return;
    if (this.clearTimer) clearTimeout(this.clearTimer);
    this.clearTimer = null;
    this.state = 'open';
    this.openedAt = Date.now();
    // The last frame of the window is empty (see close). Thus the show is not visible. The content
    // fades in after its layout and size are complete.
    win.setBounds(this.bounds);
    win.show();
    win.focus();
    win.webContents.focus();
    win.webContents.send(this.ch.open, payload);
  }

  private finishClose(): void {
    if (this.clearTimer) clearTimeout(this.clearTimer);
    this.clearTimer = null;
    if (this.state === 'closing') {
      this.state = 'hidden';
      if (this.win && !this.win.isDestroyed()) this.win.hide();
    }
    for (const r of this.closeWaiters.splice(0)) r();
  }

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;
    this.loaded = false;
    const win = createFeatureWindow({
      page: `${this.opts.id}.html`,
      bounds: () => this.bounds,
      placer: this.opts.placer,
      focusable: true,
    });
    win.on('blur', () => {
      if (this.state === 'open' && Date.now() - this.openedAt > BLUR_GRACE_MS) void this.close();
    });
    win.on('closed', () => {
      if (this.win === win) { this.win = null; this.loaded = false; this.state = 'hidden'; }
    });
    this.win = win;
    return win;
  }

  private resize(h: number): void {
    const height = Math.min(this.opts.maxHeight, Math.max(60, Math.ceil(h)));
    if (height === this.bounds.height) return;
    this.bounds = { ...this.bounds, height };
    if (this.win && !this.win.isDestroyed()) this.win.setBounds(this.bounds);
  }

  private place(near: Rect | null): void {
    const { width, maxHeight } = this.opts;
    const cursor = this.opts.locateCursor();
    const anchor = near ? { x: Math.round(near.x + near.width / 2), y: Math.round(near.y + near.height / 2) } : cursor;
    const wa = screen.getDisplayNearestPoint(anchor).workArea;
    let x: number, y: number;
    if (near) {
      // Next to the anchor (the mascot), on the side that has space. The top aligns with the anchor.
      const right = near.x + near.width + GAP;
      x = right + width <= wa.x + wa.width ? right : near.x - GAP - width;
      y = near.y - 40;
    } else {
      x = wa.x + (wa.width - width) / 2;
      y = wa.y + wa.height * 0.18;
    }
    x = Math.round(Math.min(Math.max(x, wa.x + 8), wa.x + wa.width - width - 8));
    y = Math.round(Math.min(Math.max(y, wa.y + 8), wa.y + wa.height - maxHeight - 8));
    this.bounds = { x, y, width, height: this.bounds.height };
  }
}
