import { globalShortcut } from 'electron';
import type { PlatformInfo } from './info';
import type { HotkeyResult, Hotkeys } from './types';

/**
 * Electron global shortcuts. On Wayland they only work through the desktop's GlobalShortcuts
 * portal (enabled in prepareApp); KDE supports it, many others don't yet, so there we report
 * unsupported and users bind `electron . --command=<id>` in their desktop settings instead.
 */
class ElectronHotkeys implements Hotkeys {
  constructor(readonly supported: boolean, readonly name: string) {}

  register(accelerator: string, fn: () => void): HotkeyResult {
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

export function createHotkeys(info: PlatformInfo): Hotkeys {
  if (info.display !== 'wayland') return new ElectronHotkeys(true, 'electron');
  // Electron runs through XWayland by default; X11 grabs then only see keys while our windows are
  // focused, but the portal (KDE) delivers them globally.
  return info.desktop === 'kde'
    ? new ElectronHotkeys(true, 'electron (Wayland portal)')
    : new ElectronHotkeys(true, 'electron (Wayland: may need --command fallback)');
}
