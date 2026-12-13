import { screen, type BrowserWindow, type Display } from 'electron';
import { containsPoint, type Point } from '../../shared/geometry';
import { IPC } from '../../shared/ipc';
import type { CursorLocator, WindowPlacer } from '../../platform/types';
import type { BaseState } from './index';
import { alive, createDisplayWindow } from '../../core/display-window';

interface Overlay {
  win: BrowserWindow;
  display: Display;
}

const POLL_MS = 4;

// The key ignores work-area changes. 'display-metrics-changed' also fires when only the work area
// changes, for example for an auto-hiding taskbar.
const layoutKey = (ds: Display[]): string => JSON.stringify(ds.map((d) => [d.id, d.bounds]));

/**
 * Manages one overlay per display. Each overlay is created one time and never moves. One overlay
 * that moved between displays flickered. The cause: KWin re-places XWayland windows. The reported
 * bounds then did not always agree with the requested bounds, and KWin re-placed the overlay on
 * each poll tick.
 *
 * The overlay under the cursor is "active". The active overlay gets cursor updates and draws the whip.
 */
export class OverlayManager {
  private overlays: Overlay[] = [];
  private active: Overlay | null = null;
  private pollTimer: NodeJS.Timeout | null = null;

  /** @param requestState asks the app to send the current state (for example, after a window loads). */
  constructor(
    private readonly locateCursor: CursorLocator,
    private readonly placer: WindowPlacer,
    private readonly requestState: () => void,
  ) {}

  /** Creates one hidden overlay per display. Existing overlays are destroyed first. */
  create(): void {
    this.destroy();
    this.overlays = screen.getAllDisplays().map((display) => {
      const win = createDisplayWindow(display, { clickThrough: true, onPinned: this.requestState, placer: this.placer });
      win.webContents.on('did-finish-load', this.requestState);
      return { win, display };
    });
  }

  destroy(): void {
    this.stopTracking();
    for (const o of this.overlays) if (alive(o.win)) o.win.destroy();
    this.overlays = [];
    this.active = null;
  }

  /** True if displays were added, removed or moved since the overlays were created. */
  layoutChanged(): boolean {
    return this.overlays.length > 0
      && layoutKey(screen.getAllDisplays()) !== layoutKey(this.overlays.map((o) => o.display));
  }

  /** Shows all overlays without focus and starts to send the cursor position to them. */
  show(): void {
    this.active = this.overlayAt(this.locateCursor());
    for (const o of this.live()) {
      o.win.showInactive();         // the editor window keeps the focus
      o.win.setAlwaysOnTop(true, 'screen-saver');
    }
    this.startTracking();
  }

  hide(): void {
    this.stopTracking();
    for (const o of this.live()) o.win.hide();
  }

  sendState(base: BaseState): void {
    for (const o of this.live()) {
      o.win.webContents.send(IPC.state, { ...base, origin: o.display.bounds, active: o === this.active });
    }
  }

  broadcast(channel: string, payload: unknown): void {
    for (const o of this.live()) o.win.webContents.send(channel, payload);
  }

  private startTracking(): void {
    this.stopTracking();
    this.pollTimer = setInterval(() => this.track(), POLL_MS);
  }

  private stopTracking(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  private track(): void {
    const p = this.locateCursor();
    const o = this.overlayAt(p);
    if (o !== this.active) {
      // The cursor moved to another display. The overlay of that display now draws the whip.
      this.active = o;
      this.requestState();
    }
    if (!o || !alive(o.win)) return;
    const b = o.display.bounds;
    o.win.webContents.send(IPC.cursor, { x: p.x - b.x, y: p.y - b.y });
  }

  /** Returns the overlay under the cursor. In a gap between displays, the current overlay stays active (no switching back and forth). */
  private overlayAt(p: Point): Overlay | null {
    const hit = this.overlays.find((o) => containsPoint(o.display.bounds, p));
    if (hit) return hit;
    if (this.active) return this.active;
    const d = screen.getDisplayNearestPoint(p);
    return this.overlays.find((o) => o.display.id === d.id) || this.overlays[0] || null;
  }

  private live(): Overlay[] {
    return this.overlays.filter((o) => alive(o.win));
  }
}
