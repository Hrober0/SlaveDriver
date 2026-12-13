import { Menu, Tray, nativeImage } from 'electron';
import path from 'path';
import type { CommandRegistry } from './commands';
import { commandMenu, type MenuSpec } from './command-menu';

const TRAY_MENU: MenuSpec = [
  'palette.open', '-',
  'whip.toggle', 'area.select', 'area.toggleOutline', 'area.reset', '-',
  'mascot.toggle', 'mascot.summon', 'agents.markAllRead', 'agents.mute', '-',
  'app.editFeatures', 'app.editConfig', 'app.editWords', 'app.reload', 'help.show', '-',
  'app.quit',
];

/** The tray icon. Its menu is built from commands. Thus it shows only the commands of features that are on. */
export class AppTray {
  private readonly tray: Tray;

  /** `root` is the repo folder. The icon is assets/tray.png. Electron uses tray@2x.png on displays with scale 2. */
  constructor(private readonly commands: CommandRegistry, root: string) {
    this.tray = new Tray(nativeImage.createFromPath(path.join(root, 'assets', 'tray.png')));
    this.tray.setToolTip('SlaveDriver');
    this.tray.on('click', () => {
      if (!this.commands.run('palette.open')) this.commands.run('whip.toggle');
    });
  }

  render(): void {
    const items = commandMenu(this.commands, TRAY_MENU);
    this.tray.setContextMenu(Menu.buildFromTemplate(items));
  }

  setToolTip(text: string): void {
    this.tray.setToolTip(text);
  }

  dispose(): void {
    this.tray.destroy();
  }
}
