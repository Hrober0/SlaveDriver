import type { BrowserWindow, Rectangle } from 'electron';
import type { PlatformInfo } from './info';
import type { WindowPlacer } from './types';

const alive = (w: BrowserWindow) => !w.isDestroyed();

/** Window placer for Windows and macOS. Windows go to the requested position. */
class DirectPlacer implements WindowPlacer {
  readonly name: string = 'direct';
  readonly startupDelayMs: number = 0;
  readonly focuslessClicks: boolean = true;
  readonly forwardsPointer: boolean = true;

  pinOnShow(win: BrowserWindow, bounds: () => Rectangle, onPinned?: () => void): void {
    win.on('show', () => {
      if (!alive(win)) return;
      win.setBounds(bounds());
      onPinned?.();
    });
  }

  move(win: BrowserWindow, bounds: Rectangle): void {
    if (alive(win)) win.setBounds(bounds);
  }
}

/**
 * Window placer for Linux (X11 and XWayland). KWin places XWayland windows itself when it first
 * maps them, and ignores the requested position. So the placer pins the window again a few times
 * after it shows. Moves are merged to one per about 30 ms. Each setBounds is a round trip to the
 * window manager.
 */
class LinuxPlacer extends DirectPlacer {
  readonly name: string = 'linux (re-pin on show, coalesced moves)';
  readonly startupDelayMs: number = 300;
  readonly focuslessClicks: boolean = false;
  readonly forwardsPointer: boolean = false;
  private pending = new Map<BrowserWindow, Rectangle>();
  private timer: NodeJS.Timeout | null = null;

  pinOnShow(win: BrowserWindow, bounds: () => Rectangle, onPinned?: () => void): void {
    const pin = () => {
      if (!alive(win)) return;
      win.setBounds(bounds());
      onPinned?.();
    };
    win.on('show', () => {
      pin();
      setTimeout(pin, 50);
      setTimeout(pin, 250);
    });
  }

  move(win: BrowserWindow, bounds: Rectangle): void {
    this.pending.set(win, bounds);
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      for (const [w, b] of this.pending) if (alive(w)) w.setBounds(b);
      this.pending.clear();
    }, 30);
  }
}

export const createWindowPlacer = (info: PlatformInfo): WindowPlacer =>
  info.os === 'linux' ? new LinuxPlacer() : new DirectPlacer();
