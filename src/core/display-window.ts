import { BrowserWindow, type Display } from 'electron';
import path from 'path';
import type { WindowPlacer } from '../platform/types';

export interface DisplayWindowOptions {
  /** true: the window is click-through and never gets focus (the overlay). false: a normal window that takes input. */
  clickThrough: boolean;
  /** Called each time the window is pinned (again) to its display. */
  onPinned: () => void;
  placer: WindowPlacer;
}

// The built files are next to each other in dist/.
const PRELOAD = path.join(__dirname, 'preload.js');
const PAGE = path.join(__dirname, 'overlay.html');

/** A window that covers exactly one display. The window has no frame, is transparent and is always on top. */
export function createDisplayWindow(display: Display, opts: DisplayWindowOptions): BrowserWindow {
  const win = new BrowserWindow({
    ...display.bounds,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    hasShadow: false,
    roundedCorners: false,   // Electron 43 and later cut the window corners on Linux by default
    alwaysOnTop: true,
    ...(opts.clickThrough && { movable: false, fullscreenable: false, focusable: false }),
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      // The overlay must continue to animate while it does not have focus.
      backgroundThrottling: !opts.clickThrough,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  if (opts.clickThrough) {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setIgnoreMouseEvents(true);
  }
  opts.placer.pinOnShow(win, () => display.bounds, opts.onPinned);
  win.webContents.on('console-message', ({ level, message, lineNumber, sourceId }) => {
    if (level === 'warning' || level === 'error') console.error(`[overlay] ${message} (${sourceId}:${lineNumber})`);
  });
  win.loadFile(PAGE);
  return win;
}

export const alive = (w: BrowserWindow): boolean => !w.isDestroyed();
