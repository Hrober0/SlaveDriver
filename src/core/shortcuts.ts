import type { Hotkeys } from '../platform/types';
import type { CommandRegistry } from './commands';

/**
 * Binds config.json `shortcuts` (command id -> Electron accelerator) to commands. Any command can be
 * bound; an empty string or null leaves it unbound. Rebind after config reloads or feature changes.
 */
export class ShortcutManager {
  constructor(
    private readonly commands: CommandRegistry,
    private readonly hotkeys: Hotkeys,
    private readonly bindings: () => Record<string, string | null>,
  ) {}

  rebind(): void {
    this.hotkeys.unregisterAll();
    if (!this.hotkeys.supported) {
      console.warn('Global shortcuts are not available here; bind `electron . --command=<id>` in your desktop settings.');
      return;
    }
    for (const [id, accel] of Object.entries(this.bindings())) {
      // A disabled feature's commands are simply not registered: skip quietly.
      if (!accel || !this.commands.has(id)) continue;
      const r = this.hotkeys.register(accel, () => this.commands.run(id));
      if (r === 'taken') console.warn(`Shortcut ${accel} (${id}) is taken by another app.`);
      else if (r === 'invalid') console.warn(`Invalid shortcut "${accel}" for ${id}.`);
    }
  }

  dispose(): void {
    this.hotkeys.unregisterAll();
  }
}
