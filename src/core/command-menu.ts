import type { MenuItemConstructorOptions } from 'electron';
import type { CommandRegistry } from './commands';

/** A '-' is a separator. The menu skips ids of commands that are not registered (feature off). */
export type MenuSpec = Array<string | '-'>;

/** Builds a native menu from command ids. Thus the tray menu and the mascot menu show the same commands as the palette. */
export function commandMenu(commands: CommandRegistry, spec: MenuSpec): MenuItemConstructorOptions[] {
  const items: MenuItemConstructorOptions[] = [];
  for (const id of spec) {
    if (id === '-') {
      if (items.length && items[items.length - 1].type !== 'separator') items.push({ type: 'separator' });
      continue;
    }
    const c = commands.get(id);
    if (!c || (c.visible && !c.visible())) continue;
    const v = commands.view(c);
    items.push({
      label: v.title,
      accelerator: v.shortcut,
      // Other code registers the shortcuts. The menu only shows them.
      registerAccelerator: false,
      ...(v.checked !== undefined && { type: 'checkbox' as const, checked: v.checked }),
      click: () => commands.run(id),
    });
  }
  while (items.length && items[items.length - 1].type === 'separator') items.pop();
  return items;
}
