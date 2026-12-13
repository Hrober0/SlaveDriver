import path from 'path';
import type { Feature, FeatureContext } from '../../core/feature';
import { PanelWindow } from '../../core/panel-window';
import type { HelpOpen } from './protocol';

/** Groups whose rows come and go (one per open agent): described in one line instead. */
const TRANSIENT_GROUPS = new Set(['agents.windows']);

/**
 * The cheat sheet: every command with its shortcut and what it does, plus mouse and palette keys.
 * Read-only; the palette is where commands are run. Opened by "Help: cheat sheet", F1 in the palette,
 * the tray or the mascot's right-click menu.
 */
export const helpFeature: Feature = {
  id: 'help',
  title: 'Help',
  description: 'Cheat sheet of every command, shortcut and mouse gesture.',
  enabledByDefault: true,
  activate(ctx) {
    activateHelp(ctx);
  },
};

function activateHelp(ctx: FeatureContext): void {
  const panel = new PanelWindow<HelpOpen>({
    id: 'help',
    width: 680,
    maxHeight: 780,
    placer: ctx.platform.windows,
    locateCursor: ctx.locateCursor,
  });
  ctx.subscriptions.add(panel);
  ctx.subscriptions.add(ctx.commands.register({
    id: 'help.show',
    title: 'Help: cheat sheet',
    detail: 'Every command, its shortcut and what it does',
    keywords: ['help', '?', 'shortcuts', 'keys', 'keyboard', 'cheat', 'sheet', 'commands'],
    priority: 40,
    run: () => {
      panel.toggle({
        items: ctx.commands.views(true).filter((c) => !TRANSIENT_GROUPS.has(c.group.id)),
        mascot: ctx.isActive('mascot'),
        tray: true,
        configPath: path.join(ctx.paths.userData, 'config.json'),
      });
    },
  }));
}
