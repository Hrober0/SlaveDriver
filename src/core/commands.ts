import type { CommandView, GroupView } from '../shared/commands';
import type { Disposable } from './disposable';

/**
 * A command is one action with an id. The palette, the tray menu, the mascot menu and the
 * shortcuts run commands by id. Thus a feature registers each action only one time.
 */
export interface Command {
  /** The id starts with the feature id and a dot: 'whip.toggle', 'agents.markAllRead'. Shortcuts bind to this id. */
  id: string;
  title: string | (() => string);
  /** The palette section. By default, a command that a feature registers goes into the group of that feature. */
  group?: string;
  detail?: string | (() => string | undefined);
  keywords?: string[];
  /** This makes the command a toggle. The palette shows a switch on the right. */
  checked?: () => boolean;
  /** This lets the user remove the entry from lists with an × button. Example: a finished agent. */
  dismiss?: () => void;
  /** A hidden command is not listed. Shortcuts can still bind to it and run it. */
  visible?: () => boolean;
  badge?: () => CommandView['badge'] | undefined;
  priority?: number;
  run(args?: unknown): void | Promise<void>;
}

/** A command provider makes commands when they are needed. Example: one "jump to" entry for each running agent. */
export type CommandProvider = () => Command[];

export interface GroupDef {
  id: string;
  title: string;
  order: number;
}

/** Commands without a group go into this group. */
export const DEFAULT_GROUP = 'app';

export class CommandRegistry {
  private commands = new Map<string, Command>();
  private providers = new Set<CommandProvider>();
  private groups = new Map<string, GroupDef>();

  /** @param shortcutFor gives the accelerator that is bound to a command id now. */
  constructor(private readonly shortcutFor: (id: string) => string | undefined) {}

  defineGroup(g: GroupDef): void {
    this.groups.set(g.id, g);
  }

  /** Gives a view of this registry. Its `register` puts commands into `group` if they do not name a group. */
  scoped(group: string): CommandRegistry {
    const scoped = Object.create(this) as CommandRegistry;
    scoped.register = (...cmds: Command[]) => this.register(...cmds.map((c) => ({ ...c, group: c.group ?? group })));
    scoped.registerProvider = (p: CommandProvider) =>
      this.registerProvider(() => p().map((c) => ({ ...c, group: c.group ?? group })));
    return scoped;
  }

  register(...cmds: Command[]): Disposable {
    for (const c of cmds) {
      if (this.commands.has(c.id)) console.warn(`Command ${c.id} registered twice; the last one wins.`);
      this.commands.set(c.id, c);
    }
    return {
      dispose: () => {
        for (const c of cmds) if (this.commands.get(c.id) === c) this.commands.delete(c.id);
      },
    };
  }

  registerProvider(p: CommandProvider): Disposable {
    this.providers.add(p);
    return { dispose: () => this.providers.delete(p) };
  }

  get(id: string): Command | undefined {
    return this.commands.get(id) ?? this.dynamic().find((c) => c.id === id);
  }

  has(id: string): boolean {
    return !!this.get(id);
  }

  /** Removes a dismissible entry (Command.dismiss). */
  dismiss(id: string): boolean {
    const c = this.get(id);
    if (!c?.dismiss) return false;
    try {
      c.dismiss();
    } catch (e) {
      console.error(`Dismissing ${id} failed:`, e);
    }
    return true;
  }

  /** Runs a command. Unknown ids and failures go to the log. This method never throws. */
  run(id: string, args?: unknown): boolean {
    const c = this.get(id);
    if (!c) {
      console.warn(`Unknown command: ${id}`);
      return false;
    }
    try {
      const r = c.run(args);
      if (r instanceof Promise) r.catch((e) => console.error(`Command ${id} failed:`, e));
    } catch (e) {
      console.error(`Command ${id} failed:`, e);
    }
    return true;
  }

  /**
   * Gives every visible command, static and dynamic, in a form that can go through IPC.
   * `withHidden` also lists the hidden commands that have a shortcut (example: "Open command
   * palette"). The cheat sheet uses this.
   */
  views(withHidden = false): CommandView[] {
    return [...this.commands.values(), ...this.dynamic()]
      .filter((c) => !c.visible || c.visible() || (withHidden && !!this.shortcutFor(c.id)))
      .map((c) => this.view(c));
  }

  view(c: Command): CommandView {
    const gid = c.group ?? DEFAULT_GROUP;
    const g = this.groups.get(gid);
    const group: GroupView = g
      ? { id: g.id, title: g.title, order: g.order }
      : { id: gid, title: gid, order: 500 };
    return {
      id: c.id,
      title: typeof c.title === 'function' ? c.title() : c.title,
      group,
      detail: typeof c.detail === 'function' ? c.detail() : c.detail,
      shortcut: this.shortcutFor(c.id) || undefined,
      checked: c.checked?.(),
      dismissible: !!c.dismiss || undefined,
      badge: c.badge?.(),
      priority: c.priority,
      keywords: c.keywords,
    };
  }

  private dynamic(): Command[] {
    const out: Command[] = [];
    for (const p of this.providers) {
      try {
        out.push(...p());
      } catch (e) {
        console.error('command provider failed:', e);
      }
    }
    return out;
  }
}
