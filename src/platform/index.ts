// This file picks the platform implementations once at startup. All code that is specific to an
// OS or a desktop is behind these services. The rest of the app never checks process.platform.
import { app } from 'electron';
import path from 'path';
import { CompositeCursor, type CursorSource } from './cursor/cursor-source';
import { KWinCursor } from './cursor/kwin-cursor';
import { createShortcuts } from './shortcuts';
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
  // Sounds (crack, chimes) can play without a user gesture.
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  if (info.os === 'linux') {
    // Real transparency needs this switch. It also needs a running compositor.
    app.commandLine.appendSwitch('enable-transparent-visuals');
  }
  if (info.display === 'wayland') {
    // Shortcuts go through the desktop portal if the desktop has one. KDE has one.
    app.commandLine.appendSwitch('enable-features', 'GlobalShortcutsPortal');
  }
  // System notifications on Windows need an app id.
  if (info.os === 'windows') app.setAppUserModelId('SlaveDriver');
}

export function createPlatform(userData: string, info: PlatformInfo = detectPlatform()): Platform {
  const helpers: Array<{ start(): Promise<boolean>; stop(): Promise<void> }> = [];
  const sources: CursorSource[] = [];
  let kwinActive = false;
  let cursorName = 'electron';

  if (info.display === 'wayland' && info.desktop === 'kde') {
    // KWin knows the real pointer position. KWin sends it to the app over D-Bus.
    const kwin = new KWinCursor(path.join(userData, 'kwin'));
    sources.push(kwin);
    helpers.push({ start: async () => (kwinActive = await kwin.start()), stop: () => kwin.stop() });
    cursorName = 'kwin (D-Bus) + electron';
  } else if (info.display === 'wayland') {
    cursorName = 'electron + window hints (Wayland: pointer only visible over our windows)';
  }
  // Under Wayland, Electron sees the pointer only over its own windows. A helper (KWin) removes this limit.
  const cursor = new CompositeCursor(cursorName, sources, () => info.display !== 'wayland' || kwinActive);

  const platform: Platform = {
    info,
    cursor,
    windows: createWindowPlacer(info),
    shortcuts: createShortcuts(info),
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
      `shortcuts: ${platform.shortcuts.name}`,
      `notifier: ${platform.notifier.name}${platform.notifier.supported ? '' : ' [unavailable]'}`,
      `launcher: ${platform.launcher.name}`,
      `processes: ${platform.processes.name}`,
    ],
  };
  return platform;
}
