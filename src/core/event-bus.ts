import type { Rect } from '../shared/geometry';
import type { AgentAlert, AgentInfo } from '../shared/agent-protocol';
import type { SharedMascot } from '../shared/types';
import type { Disposable } from './disposable';

/**
 * All messages between features. A feature never imports another feature. A feature emits a
 * message on the event bus. The features that are on listen. Add a key when a new feature has a
 * new message.
 */
export interface AppEvents {
  /** The app loaded config.json again, or config.json changed. */
  'config:changed': void;
  /** A feature was switched on or off. */
  'features:changed': void;
  /** Command titles or checkmarks can have changed. The tray menu and the other menus build again. */
  'commands:changed': void;
  'area:changed': Rect;
  'mascot:changed': SharedMascot;
  /** The overlay shows the whip (true) or does not show it (false). */
  'whip:changed': boolean;
  'agents:changed': AgentInfo[];
  /** An agent needs the user: it finished, asked a question, or waits for permission. */
  'agents:alert': AgentAlert;
  /** A short message for the user. It shows as a toast, or as a system notification when the toasts feature is off. */
  'notice': Notice;
}

export interface Notice {
  title: string;
  text: string;
  tone?: 'info' | 'done' | 'question' | 'attention';
}

type Handler<T> = (value: T) => void;

/** The event bus: a small typed publish/subscribe channel. Handler errors go to the log. The emitter never gets them. */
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
