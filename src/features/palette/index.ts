import type { Rect } from '../../shared/geometry';
import type { PaletteOpen } from '../../shared/commands';
import type { Feature, FeatureContext } from '../../core/feature';
import { onIpc } from '../../core/ipc';
import { PanelWindow } from '../../core/panel-window';
import { PALETTE_CH, type PaletteRun } from './protocol';

export interface PaletteOpenArgs {
  /** Open next to this global rect (for example, the mascot), not in the center. */
  near?: Rect | null;
  /** Search text to fill in at open. */
  query?: string;
}

/** The palette: one searchable list of all commands of all enabled features. */
export const paletteFeature: Feature = {
  id: 'palette',
  title: 'Command palette',
  description: 'Searchable list of every command (shortcut, mascot click or tray click).',
  enabledByDefault: true,
  activate(ctx) {
    activatePalette(ctx);
  },
};

function activatePalette(ctx: FeatureContext): void {
  const panel = new PanelWindow<PaletteOpen>({
    id: 'palette',
    width: 580,
    maxHeight: 560,
    placer: ctx.platform.windows,
    locateCursor: ctx.locateCursor,
  });
  ctx.subscriptions.add(panel);
  ctx.subscriptions.add(ctx.commands.register({
    id: 'palette.open',
    title: 'Open command palette',
    keywords: ['commands', 'menu', 'terminal'],
    visible: () => false,
    run: (args) => {
      const a = (args ?? {}) as PaletteOpenArgs;
      panel.toggle({ items: ctx.commands.views(), query: a.query ?? '' }, a.near ?? null);
    },
  }));
  // Keep an open palette up to date. Toggles change in place. Removed agents go away. New agents appear.
  let pending: NodeJS.Timeout | null = null;
  const refresh = () => {
    if (pending || !panel.isOpen) return;
    pending = setTimeout(() => {
      pending = null;
      if (panel.isOpen) panel.send(PALETTE_CH.items, ctx.commands.views());
    }, 30);
  };
  ctx.subscriptions.add(() => { if (pending) clearTimeout(pending); });
  for (const ev of ['commands:changed', 'features:changed', 'agents:changed', 'config:changed'] as const) {
    ctx.subscriptions.add(ctx.bus.on(ev, refresh));
  }
  ctx.subscriptions.add(onIpc<PaletteRun>(PALETTE_CH.run, async (_e, r) => {
    if (r.stay) {
      // A toggle: change it and show the new state. The palette stays open.
      ctx.commands.run(r.id);
      refresh();
      return;
    }
    // Close the palette first, so the focus goes back to the previous window. Then run the command.
    await panel.close();
    ctx.commands.run(r.id);
  }));
  ctx.subscriptions.add(onIpc<string>(PALETTE_CH.dismiss, (_e, id) => {
    ctx.commands.dismiss(id);
    refresh();
  }));
}
