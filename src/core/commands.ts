import type { CommandView, GroupView } from '../shared/commands';
import type { Disposable } from './disposable';

/**
 * A command: the single unit of "do something". The palette, tray, mascot menu and global
 * shortcuts all just run commands by id, so a feature only has to register its actions once.
 */
export interface Command {
  /** Dotted, namespaced by feature: 'whip.toggle', 'agents.markAllRead'. Shortcuts bind to this. */
  id: string;
  title: string | (() => string);
  /** Palette section. Commands registered by a feature land in that feature's group by default. */
  group?: string;
  detail?: string | (() => string | undefined);
  keywords?: string[];
  /** Makes it a toggle, shown with a switch on the right. */
  checked?: () => boolean;
  /** Lets the user remove this entry from lists (an × button), e.g. a finished agent. */
  dismiss?: () => void;
  /** Hidden commands can still be bound to shortcuts and run, but are not listed. */
  visible?: () => boolean;
  badge?: () => CommandView['badge'] | undefined;
  priority?: number;
  run(args?: unknown): void | Promise<void>;
}

/** Produces commands on demand (e.g. one "jump to" entry per running agent). */
export type CommandProvider = () => Command[];

export interface GroupDef {
  id: string;
  title: string;
  order: number;
}

/** Commands without a group end up here. */
export const DEFAULT_GROUP = 'app';

export class CommandRegistry {
  private commands = new Map<string, Command>();
  private providers = new Set<CommandProvider>();
  private groups = new Map<string, GroupDef>();

  /** @param shortcutFor the accelerator currently bound to a command id. */
  constructor(private readonly shortcutFor: (id: string) => string | undefined) {}

  defineGroup(g: GroupDef): void {
    this.groups.set(g.id, g);
  }

  /** A view of this registry whose `register` puts commands into `group` unless they name one. */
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

  /** Runs a command; unknown ids and failures are logged, never thrown. */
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
   * Every visible command, static and dynamic, ready to cross IPC. `withHidden` also lists hidden
   * commands that have a shortcut (e.g. "Open command palette"), for the cheat sheet.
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
