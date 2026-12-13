import type { AgentArea } from './agent-area';
import type { CommandRegistry } from './commands';
import type { ConfigStore } from './config-store';
import { DisposableStore, type Disposable } from './disposable';
import type { EventBus } from './event-bus';
import type { MascotModel } from './mascot-model';
import type { StateStore } from './state-store';
import type { WordsStore } from './words-store';
import type { Platform } from '../platform';

/** The services that each feature can use. Features talk to each other only through `bus` (the event bus) and `commands`. */
export interface AppServices {
  config: ConfigStore;
  state: StateStore;
  words: WordsStore;
  commands: CommandRegistry;
  bus: EventBus;
  area: AgentArea;
  mascot: MascotModel;
  /** The platform layer: all code that differs between operating systems and desktops (cursor, window placement, shortcuts, system notifications, start of programs). */
  platform: Platform;
  /** Short form of platform.cursor.position(). */
  locateCursor: () => import('../shared/geometry').Point;
  /** Tells if another feature is on now. Use it only for optional cooperation, never for a hard dependency. */
  isActive(featureId: string): boolean;
  paths: {
    /** The project root (words.json, hooks/). */
    root: string;
    /** The built files (dist/). */
    dist: string;
    userData: string;
  };
}

export interface FeatureContext extends AppServices {
  /** The app disposes everything in this store when the feature is switched off. */
  subscriptions: DisposableStore;
}

/**
 * A feature is one optional part of the app, in src/features/<id>/. To add a feature, make its
 * folder with an index.ts that exports a Feature. Then list it in src/features/index.ts.
 * Switch-off disposes `subscriptions`. Thus, register everything there.
 */
export interface Feature {
  id: string;
  title: string;
  description: string;
  /** The default for features.json `<id>`. Installed features are usually on. */
  enabledByDefault: boolean;
  /** The defaults for the config.json section `<id>`, if the feature has settings. */
  configDefaults?: Record<string, unknown>;
  activate(ctx: FeatureContext): void;
}

/** Switches features on and off while the app runs, as features.json tells. */
export class FeatureHost implements Disposable {
  private active = new Map<string, DisposableStore>();

  constructor(
    readonly all: readonly Feature[],
    private readonly services: () => AppServices,
    private readonly flags: () => Record<string, boolean>,
    private readonly onChange: () => void,
  ) {}

  isEnabled(id: string): boolean {
    const f = this.all.find((x) => x.id === id);
    return !!f && (this.flags()[id] ?? f.enabledByDefault);
  }

  isActive(id: string): boolean {
    return this.active.has(id);
  }

  /** Activates and deactivates features so that they agree with features.json. */
  sync(): void {
    let changed = false;
    for (const f of this.all) {
      const want = this.isEnabled(f.id);
      if (want && !this.active.has(f.id)) {
        const subscriptions = new DisposableStore();
        this.active.set(f.id, subscriptions);
        try {
          const services = this.services();
          f.activate({ ...services, commands: services.commands.scoped(f.id), subscriptions });
          console.log(`Feature on: ${f.id}`);
        } catch (e) {
          console.error(`Feature ${f.id} failed to start:`, e);
          subscriptions.dispose();
          this.active.delete(f.id);
        }
        changed = true;
      } else if (!want && this.active.has(f.id)) {
        this.active.get(f.id)!.dispose();
        this.active.delete(f.id);
        console.log(`Feature off: ${f.id}`);
        changed = true;
      }
    }
    if (changed) this.onChange();
  }

  dispose(): void {
    for (const s of [...this.active.values()].reverse()) s.dispose();
    this.active.clear();
  }
}
