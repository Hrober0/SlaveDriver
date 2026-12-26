import { BrowserWindow, type Rectangle } from 'electron';
import path from 'path';
import type { WindowPlacer } from '../platform/types';

export interface FeatureWindowOptions {
  /** The built page in dist/. Example: 'mascot.html'. */
  page: string;
  /** Gives the correct bounds of the window. The app asks again each time the window manager can have moved the window. */
  bounds: () => Rectangle;
  placer: WindowPlacer;
  /** false: clicks work, but the window never gets keyboard focus (mascot). */
  focusable: boolean;
  /** Continue to draw while the window is in the background (animations). */
  animate?: boolean;
}

/** A small window for the UI of one feature. The window has no frame, is transparent and is always on top. */
export function createFeatureWindow(opts: FeatureWindowOptions): BrowserWindow {
  const win = new BrowserWindow({
    ...opts.bounds(),
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    roundedCorners: false,   // Electron 43 and later cut the window corners on Linux by default
    alwaysOnTop: true,
    focusable: opts.focusable,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: !opts.animate,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  opts.placer.pinOnShow(win, opts.bounds);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.webContents.on('console-message', ({ level, message, lineNumber, sourceId }) => {
    if (level === 'warning' || level === 'error') console.error(`[${opts.page}] ${message} (${sourceId}:${lineNumber})`);
  });
  // A feature window never goes to a different page. It never opens popups.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadFile(path.join(__dirname, opts.page));
  return win;
}
