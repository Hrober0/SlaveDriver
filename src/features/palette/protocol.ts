// The palette is a panel (src/shared/panel.ts, id 'palette'). These are its additional messages.
export const PALETTE_CH = {
  /** window -> main: run a command (PaletteRun). */
  run: 'sd:palette:run',
  /** window -> main: remove this dismissible entry (the × of an agent row). */
  // Not 'sd:palette:dismiss': panelChannels('palette').dismiss has that name and closes the panel.
  remove: 'sd:palette:remove',
  /** main -> window: the command list changed while the palette is open (no new open, the query stays). */
  items: 'sd:palette:items',
} as const;

export interface PaletteRun {
  id: string;
  /** Keep the palette open (for toggles: the switch changes in place). */
  stay?: boolean;
}
