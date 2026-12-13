// Picks the platform implementations once at startup. Everything OS- or desktop-specific is behind
// these services; the rest of the app never checks process.platform.
import { app } from 'electron';
import path from 'path';
import { CompositeCursor, type CursorSource } from './cursor/cursor-source';
import { KWinCursor } from './cursor/kwin-cursor';
import { createHotkeys } from './hotkeys';
import { describeInfo, detectPlatform, type PlatformInfo } from './info';
import { createLauncher } from './launcher';
import { createProcesses } from './processes';
import { createNotifier } from './notifier';
import type { Platform } from './types';
import { createWindowPlacer } from './windows';

export type { Platform } from './types';
export type { PlatformInfo } from './info';

/** Command-line switches and app settings that must be applied before the app is ready. */
export function prepareApp(info: PlatformInfo = detectPlatform()): void {
  // Let sounds play without a user gesture (crack, chimes).
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  if (info.os === 'linux') {
    // Real transparency needs this (and a running compositor).
    app.commandLine.appendSwitch('enable-transparent-visuals');
  }
  if (info.display === 'wayland') {
    // Global shortcuts through the desktop portal where the desktop offers it (KDE does).
    app.commandLine.appendSwitch('enable-features', 'GlobalShortcutsPortal');
  }
  // Windows toasts need an app id.
  if (info.os === 'windows') app.setAppUserModelId('SlaveDriver');
}

export function createPlatform(userData: string, info: PlatformInfo = detectPlatform()): Platform {
  const helpers: Array<{ start(): Promise<boolean>; stop(): Promise<void> }> = [];
  const sources: CursorSource[] = [];
  let kwinActive = false;
  let cursorName = 'electron';

  if (info.display === 'wayland' && info.desktop === 'kde') {
    // KWin knows the real pointer position and pushes it to us over D-Bus.
    const kwin = new KWinCursor(path.join(userData, 'kwin'));
    sources.push(kwin);
    helpers.push({ start: async () => (kwinActive = await kwin.start()), stop: () => kwin.stop() });
    cursorName = 'kwin (D-Bus) + electron';
  } else if (info.display === 'wayland') {
    cursorName = 'electron + window hints (Wayland: pointer only visible over our windows)';
  }
  // Under Wayland Electron only sees the pointer over its own windows, unless a helper (KWin) runs.
  const cursor = new CompositeCursor(cursorName, sources, () => info.display !== 'wayland' || kwinActive);

  const platform: Platform = {
    info,
    cursor,
    windows: createWindowPlacer(info),
    hotkeys: createHotkeys(info),
    notifier: createNotifier(info),
    launcher: createLauncher(info),
    processes: createProcesses(info),
    async start() {
      await Promise.all(helpers.map((h) => h.start().catch(() => false)));
    },
    async stop() {
      await Promise.all(helpers.map((h) => h.stop().catch(() => undefined)));
    },
    describe: () => [
      `system:   ${describeInfo(info)}`,
      `cursor:   ${cursor.name}${cursor.global ? '' : ' [not global]'}`,
      `windows:  ${platform.windows.name}`,
      `hotkeys:  ${platform.hotkeys.name}`,
      `notices:  ${platform.notifier.name}${platform.notifier.supported ? '' : ' [unavailable]'}`,
      `launcher: ${platform.launcher.name}`,
      `processes: ${platform.processes.name}`,
    ],
  };
  return platform;
}
