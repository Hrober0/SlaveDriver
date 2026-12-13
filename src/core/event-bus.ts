import type { Rect } from '../shared/geometry';
import type { AgentAlert, AgentInfo } from '../shared/agent-protocol';
import type { SharedMascot } from '../shared/types';
import type { Disposable } from './disposable';

/**
 * Everything features tell each other. Features never import each other: they publish here and
 * whoever is enabled listens. Add a key when a new feature has something to say.
 */
export interface AppEvents {
  /** config.json was (re)loaded or changed. */
  'config:changed': void;
  /** A feature was switched on or off. */
  'features:changed': void;
  /** Command titles/checkmarks may have changed: tray and menus rebuild. */
  'commands:changed': void;
  'area:changed': Rect;
  'mascot:changed': SharedMascot;
  /** The whip overlay is drawn (true) or holstered (false). */
  'whip:changed': boolean;
  'agents:changed': AgentInfo[];
  /** An agent needs the user: finished, asked a question, waits for permission. */
  'agents:alert': AgentAlert;
  /** A short message for the user: a toast, or a system notification when toasts are off. */
  'notify': Notice;
}

export interface Notice {
  title: string;
  text: string;
  tone?: 'info' | 'done' | 'question' | 'attention';
}

type Handler<T> = (value: T) => void;

/** A small typed pub/sub. Handler errors are logged, never thrown at the emitter. */
export class EventBus<E extends object = AppEvents> {
  private handlers = new Map<keyof E, Set<Handler<never>>>();

  on<K extends keyof E>(event: K, fn: Handler<E[K]>): Disposable {
    let set = this.handlers.get(event);
    if (!set) this.handlers.set(event, (set = new Set()));
    set.add(fn as Handler<never>);
    return { dispose: () => set!.delete(fn as Handler<never>) };
  }

  emit<K extends keyof E>(event: K, ...value: E[K] extends void ? [] : [E[K]]): void {
    for (const fn of [...(this.handlers.get(event) || [])]) {
      try {
        (fn as Handler<unknown>)(value[0]);
      } catch (e) {
        console.error(`handler for "${String(event)}" failed:`, e);
      }
    }
  }
}
