import { BrowserWindow, type Rectangle } from 'electron';
import path from 'path';
import type { WindowPlacer } from '../platform/types';

export interface FeatureWindowOptions {
  /** Built page in dist/, e.g. 'mascot.html'. */
  page: string;
  /** Where the window belongs; asked again whenever the window manager may have moved it. */
  bounds: () => Rectangle;
  placer: WindowPlacer;
  /** false: clicks work but the window never takes keyboard focus (mascot). */
  focusable: boolean;
  /** Keep rendering while in the background (animations). */
  animate?: boolean;
}

/** A small frameless, transparent, always-on-top window for a feature's own UI. */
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
  win.webContents.on('console-message', (_e, level, message, line, source) => {
    if (level >= 2) console.error(`[${opts.page}] ${message} (${source}:${line})`);
  });
  // Feature windows never navigate anywhere or open popups.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadFile(path.join(__dirname, opts.page));
  return win;
}
