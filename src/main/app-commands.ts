import { app, BrowserWindow } from 'electron';
import path from 'path';
import type { Command } from '../core/commands';
import type { AppServices, FeatureHost } from '../core/feature';

/** The commands of the app itself. They do not belong to a feature. */
export function appCommands(s: AppServices, features: FeatureHost, featuresFile: string, reload: () => void): Command[] {
  return [
    {
      id: 'app.editFeatures',
      title: 'Features: switch on or off…',
      detail: () => {
        const off = features.all.filter((f) => !features.isEnabled(f.id)).map((f) => f.title);
        return `Opens features.json; set one to false to remove it${off.length ? ` · off: ${off.join(', ')}` : ''}`;
      },
      keywords: ['features', 'enable', 'disable', 'plugins', 'modules', 'turn off', 'hide'],
      run: () => s.platform.launcher.openPath(featuresFile),
    },
    {
      id: 'app.editConfig',
      title: 'Edit config.json',
      detail: 'Settings and all shortcuts',
      keywords: ['settings', 'shortcuts', 'keys', 'preferences'],
      run: () => s.platform.launcher.openPath(s.config.filePath),
    },
    {
      id: 'app.editWords',
      title: 'Edit words.json',
      detail: 'What the mascot yells',
      run: () => s.platform.launcher.openPath(s.words.filePath),
    },
    {
      id: 'app.openDataFolder',
      title: 'Open settings folder',
      run: () => s.platform.launcher.openPath(path.dirname(s.config.filePath)),
    },
    {
      id: 'app.platformInfo',
      title: 'Show platform info',
      detail: 'Which cursor, window, shortcut and system notification implementation is in use',
      keywords: ['debug', 'system', 'linux', 'windows', 'wayland', 'diagnostics'],
      run: () => {
        const lines = s.platform.describe();
        console.log(lines.join('\n'));
        s.bus.emit('notice', { title: 'Platform', text: lines.join(' · ') });
      },
    },
    {
      id: 'app.reload',
      title: 'Reload config + words',
      keywords: ['refresh'],
      run: reload,
    },
    {
      id: 'app.reloadWindows',
      title: 'Reload all windows',
      detail: 'Picks up rebuilt UI without restarting (used by npm run dev)',
      keywords: ['dev', 'refresh'],
      run: () => { for (const w of BrowserWindow.getAllWindows()) w.webContents.reloadIgnoringCache(); },
    },
    {
      id: 'app.restart',
      title: 'Restart SlaveDriver',
      run: () => { app.relaunch(); app.quit(); },
    },
    {
      id: 'app.quit',
      title: 'Quit SlaveDriver',
      keywords: ['exit', 'close'],
      run: () => app.quit(),
    },
  ];
}
