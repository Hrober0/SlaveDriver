/** A section of the palette. Usually one section is one feature. "Agent windows" is first and "App" is last. */
export interface GroupView {
  id: string;
  title: string;
  /** The palette shows the sections in this order. */
  order: number;
}

/** A command as the menus and the palette see it. It has no functions, because it goes through IPC. */
export interface CommandView {
  id: string;
  title: string;
  group: GroupView;
  /** Second line in the palette. */
  detail?: string;
  /** The shortcut from config.json `shortcuts`, if one exists. */
  shortcut?: string;
  /** Current state of a toggle command. */
  checked?: boolean;
  /** True if the item has an × that removes it from the list. */
  dismissible?: boolean;
  badge?: { label: string; color: string };
  /** A higher value comes first when the search text is empty. */
  priority?: number;
  keywords?: string[];
}

/** The data that the palette gets when it opens. */
export interface PaletteOpen {
  items: CommandView[];
  query: string;
}
