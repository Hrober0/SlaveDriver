import { BrowserWindow, screen, type WebContents } from 'electron';
import type { Rect } from '../../shared/geometry';
import { IPC } from '../../shared/ipc';
import type { CursorLocator, WindowPlacer } from '../../platform/types';
import type { BaseState } from './index';
import { alive, createDisplayWindow } from '../../core/display-window';

export interface AgentAreaSelectorEvents {
  /** Sends the current state. Called when a window finishes loading or is pinned again. */
  requestState: () => void;
  /** The user closed a selector window (for example, with Alt+F4). */
  cancelled: () => void;
}

/**
 * Lets the user drag a box to select the agent area.
 *
 * On Linux, a window cannot change between click-through/unfocusable and interactive.
 * setFocusable does nothing there. Under XWayland/KWin, the input region does not always come back.
 * Thus the agent area selection uses its own normal windows, one per display. These windows take
 * input from the start.
 */
export class AgentAreaSelector {
  private windows: BrowserWindow[] = [];

  constructor(
    private readonly locateCursor: CursorLocator,
    private readonly placer: WindowPlacer,
    private readonly events: AgentAreaSelectorEvents,
  ) {}

  get isOpen(): boolean {
    return this.windows.length > 0;
  }

  open(): void {
    this.close();
    const focusId = screen.getDisplayNearestPoint(this.locateCursor()).id;
    for (const d of screen.getAllDisplays()) {
      const w = createDisplayWindow(d, { clickThrough: false, onPinned: this.events.requestState, placer: this.placer });
      this.windows.push(w);
      w.webContents.on('did-finish-load', () => {
        if (!alive(w)) return;
        w.show();
        if (d.id === focusId) w.focus();
        this.events.requestState();
      });
      w.on('closed', () => {
        // The window closed without close() (for example, with Alt+F4). This is a cancel.
        if (this.windows.includes(w)) this.events.cancelled();
      });
    }
  }

  close(): void {
    const ws = this.windows;
    this.windows = [];
    for (const w of ws) if (alive(w)) w.close();
  }

  sendState(base: BaseState): void {
    for (const w of this.live()) {
      w.webContents.send(IPC.state, { ...base, origin: w.getBounds(), active: false });
    }
  }

  /** Converts a rect local to `sender`'s window into global screen coordinates. */
  toGlobal(sender: WebContents, r: Rect): Rect | null {
    const src = BrowserWindow.fromWebContents(sender);
    if (!src || !alive(src)) return null;
    const o = src.getBounds();
    return { x: r.x + o.x, y: r.y + o.y, width: r.width, height: r.height };
  }

  /**
   * Shows the drag box on all displays. A drag can start on one display and end on another one.
   * The window where the drag started continues to get the pointer events, also with coordinates
   * outside the window.
   */
  mirrorDrag(sender: WebContents, r: Rect | null): void {
    const global = r && this.toGlobal(sender, r);
    if (r && !global) return;
    for (const w of this.live()) {
      const b = w.getBounds();
      w.webContents.send(IPC.drag, global && { ...global, x: global.x - b.x, y: global.y - b.y });
    }
  }

  private live(): BrowserWindow[] {
    return this.windows.filter(alive);
  }
}
