import type { MenuItemConstructorOptions } from 'electron';
import type { CommandRegistry } from './commands';

/** '-' is a separator. Ids of commands that are not registered (feature off) are skipped. */
export type MenuSpec = Array<string | '-'>;

/** Builds a native menu from command ids, so the tray and the mascot menu stay in step with the palette. */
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
      // Global shortcuts are handled elsewhere; the menu only displays them.
      registerAccelerator: false,
      ...(v.checked !== undefined && { type: 'checkbox' as const, checked: v.checked }),
      click: () => commands.run(id),
    });
  }
  while (items.length && items[items.length - 1].type === 'separator') items.pop();
  return items;
}
