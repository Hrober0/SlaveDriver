// The cheat sheet is a panel (src/shared/panel.ts) with id 'help'; this is what it opens with.
import type { CommandView } from '../../shared/commands';

export interface HelpOpen {
  /** Every command, including hidden ones that have a shortcut. Agent window rows are left out. */
  items: CommandView[];
  /** Which mouse gestures exist right now (they belong to features that may be off). */
  mascot: boolean;
  tray: boolean;
  /** Where shortcuts are configured. */
  configPath: string;
}
