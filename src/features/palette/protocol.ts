// The palette is a panel (src/shared/panel.ts, id 'palette'); these are its extra messages.
export const PALETTE_CH = {
  /** window -> main: run a command (PaletteRun). */
  run: 'sd:palette:run',
  /** window -> main: remove this dismissible entry (an agent row's ×). */
  dismiss: 'sd:palette:dismiss',
  /** main -> window: the command list changed while open (no re-open, query kept). */
  items: 'sd:palette:items',
} as const;

export interface PaletteRun {
  id: string;
  /** Keep the palette open (toggles: the switch flips in place). */
  stay?: boolean;
}
