/** A disposable is something that can be removed: a listener, a window, a timer, a full feature. */
export interface Disposable {
  dispose(): void;
}

export type DisposableLike = Disposable | (() => void);

export const toDisposable = (fn: () => void): Disposable => ({ dispose: fn });

/** Collects disposables. It disposes them in reverse order: the last one added is disposed first. */
export class DisposableStore implements Disposable {
  private items: Disposable[] = [];

  add<T extends DisposableLike>(d: T): T {
    this.items.push(typeof d === 'function' ? toDisposable(d) : d);
    return d;
  }

  dispose(): void {
    const items = this.items.reverse();
    this.items = [];
    for (const d of items) {
      try {
        d.dispose();
      } catch (e) {
        console.error('dispose failed:', e);
      }
    }
  }
}
