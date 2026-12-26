import { globalShortcut } from 'electron';
import type { PlatformInfo } from './info';
import type { ShortcutResult, GlobalShortcuts } from './types';

/**
 * Shortcuts through Electron global shortcuts. On Wayland, they work only through the
 * GlobalShortcuts portal of the desktop (prepareApp enables it). KDE supports the portal. Many
 * other desktops do not support it yet. On those desktops, the app reports shortcuts as unsupported,
 * and the user binds `electron . --command=<id>` in the desktop settings instead.
 */
class ElectronShortcuts implements GlobalShortcuts {
  constructor(readonly supported: boolean, readonly name: string) {}

  register(accelerator: string, fn: () => void): ShortcutResult {
    if (!this.supported) return 'unsupported';
    try {
      return globalShortcut.register(accelerator, fn) ? 'ok' : 'taken';
    } catch {
      return 'invalid';
    }
  }

  unregisterAll(): void {
    globalShortcut.unregisterAll();
  }
}

export function createShortcuts(info: PlatformInfo): GlobalShortcuts {
  if (info.display !== 'wayland') return new ElectronShortcuts(true, 'electron');
  // The start scripts run Electron through XWayland. X11 key grabs then see keys only while a window of
  // the app has focus. The portal (KDE) delivers the keys globally.
  return info.desktop === 'kde'
    ? new ElectronShortcuts(true, 'electron (Wayland portal)')
    : new ElectronShortcuts(true, 'electron (Wayland: may need --command fallback)');
}
