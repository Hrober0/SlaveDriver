/** A section of the palette: usually one feature, plus "Agent windows" on top and "App" last. */
export interface GroupView {
  id: string;
  title: string;
  /** Sections are shown in this order. */
  order: number;
}

/** A command as menus and the palette see it (no functions: it crosses IPC). */
export interface CommandView {
  id: string;
  title: string;
  group: GroupView;
  /** Second line in the palette. */
  detail?: string;
  /** Accelerator bound in config.json `shortcuts`, if any. */
  shortcut?: string;
  /** For toggles: current state. */
  checked?: boolean;
  /** Has an × that removes it from the list. */
  dismissible?: boolean;
  badge?: { label: string; color: string };
  /** Higher sorts first when nothing is typed. */
  priority?: number;
  keywords?: string[];
}

/** What the palette window gets when it opens. */
export interface PaletteOpen {
  items: CommandView[];
  query: string;
}
