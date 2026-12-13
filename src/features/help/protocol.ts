// The cheat sheet is a panel (src/shared/panel.ts) with id 'help'. This is the data it opens with.
import type { CommandView } from '../../shared/commands';

export interface HelpOpen {
  /** All commands, also hidden commands that have a shortcut. Agent window rows are not included. */
  items: CommandView[];
  /** The mouse actions that exist now (they belong to features that can be off). */
  mascot: boolean;
  tray: boolean;
  /** The file where the shortcuts are configured. */
  configPath: string;
}
