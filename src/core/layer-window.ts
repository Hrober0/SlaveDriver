import { BrowserWindow, type Display } from 'electron';
import path from 'path';
import type { WindowPlacer } from '../platform/types';

export interface LayerWindowOptions {
  /** Click-through, never focusable (the whip overlay). Otherwise a normal window taking input. */
  clickThrough: boolean;
  /** Called each time the window has been (re)pinned to its display. */
  onPinned: () => void;
  placer: WindowPlacer;
}

// Built files live next to each other in dist/.
const PRELOAD = path.join(__dirname, 'preload.js');
const PAGE = path.join(__dirname, 'overlay.html');

/** A frameless, transparent, always-on-top window covering exactly one display. */
export function createLayerWindow(display: Display, opts: LayerWindowOptions): BrowserWindow {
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
    alwaysOnTop: true,
    ...(opts.clickThrough && { movable: false, fullscreenable: false, focusable: false }),
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      // The whip overlay must keep animating while unfocused.
      backgroundThrottling: !opts.clickThrough,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  if (opts.clickThrough) {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setIgnoreMouseEvents(true);
  }
  opts.placer.pinOnShow(win, () => display.bounds, opts.onPinned);
  win.webContents.on('console-message', (_e, level, message, line, source) => {
    if (level >= 2) console.error(`[overlay] ${message} (${source}:${line})`);
  });
  win.loadFile(PAGE);
  return win;
}

export const alive = (w: BrowserWindow): boolean => !w.isDestroyed();
