import { Menu, Tray, nativeImage, type NativeImage } from 'electron';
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

  constructor(private readonly commands: CommandRegistry) {
    this.tray = new Tray(makeTrayIcon());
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

/** A 16x16 whip, drawn pixel by pixel. Thus the app needs no image files. */
function makeTrayIcon(): NativeImage {
  const s = 16;
  const buf = Buffer.alloc(s * s * 4);
  const px = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= s || y >= s) return;
    const i = (y * s + x) * 4;
    buf[i] = 30; buf[i + 1] = 60; buf[i + 2] = 130; buf[i + 3] = 255; // BGRA brown
  };
  for (let t = 0; t < 1; t += 0.01) {
    if (t < 0.35) {
      // handle: a thick diagonal line
      const x = Math.round(2 + t * 14);
      const y = Math.round(14 - t * 14);
      px(x, y); px(x + 1, y); px(x, y + 1);
    } else {
      // lash: a curve
      const x = Math.round(7 + 7 * Math.sin((t - 0.35) * 4.5));
      const y = Math.round(9 - 7 * Math.sin((t - 0.35) * 3) + (t - 0.35) * 8);
      px(x, y);
    }
  }
  return nativeImage.createFromBitmap(buf, { width: s, height: s });
}
