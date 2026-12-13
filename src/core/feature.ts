import type { AgentArea } from './agent-area';
import type { CommandRegistry } from './commands';
import type { ConfigStore } from './config-store';
import { DisposableStore, type Disposable } from './disposable';
import type { EventBus } from './event-bus';
import type { MascotModel } from './mascot-model';
import type { StateStore } from './state-store';
import type { WordsStore } from './words-store';
import type { Platform } from '../platform';

/** Services every feature may use. Features talk to each other only through `bus` and `commands`. */
export interface AppServices {
  config: ConfigStore;
  state: StateStore;
  words: WordsStore;
  commands: CommandRegistry;
  bus: EventBus;
  area: AgentArea;
  mascot: MascotModel;
  /** Everything that differs between OSes/desktops: cursor, window placement, hotkeys, notices, launching. */
  platform: Platform;
  /** Shorthand for platform.cursor.position(). */
  locateCursor: () => import('../shared/geometry').Point;
  /** Is another feature currently on? (For optional cooperation, never for hard dependencies.) */
  isActive(featureId: string): boolean;
  paths: {
    /** Project root (words.json, hooks/). */
    root: string;
    /** Built files (dist/). */
    dist: string;
    userData: string;
  };
}

export interface FeatureContext extends AppServices {
  /** Everything added here is disposed when the feature is switched off. */
  subscriptions: DisposableStore;
}

/**
 * One optional piece of the app, living in src/features/<id>/. To add a feature: create its
 * folder with an index.ts exporting a Feature, then list it in src/features/index.ts.
 * Switching it off disposes `subscriptions`, so register everything there.
 */
export interface Feature {
  id: string;
  title: string;
  description: string;
  /** Default for features.json `<id>`. Installed features are normally on. */
  enabledByDefault: boolean;
  /** Defaults for the config.json section `<id>`, if the feature has settings. */
  configDefaults?: Record<string, unknown>;
  activate(ctx: FeatureContext): void;
}

/** Turns features on and off at runtime according to features.json. */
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

  /** Activates/deactivates features to match the config. */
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
