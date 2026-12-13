/** Something that can be torn down: a listener, a window, a timer, a whole feature. */
export interface Disposable {
  dispose(): void;
}

export type DisposableLike = Disposable | (() => void);

export const toDisposable = (fn: () => void): Disposable => ({ dispose: fn });

/** Collects disposables and disposes them in reverse order (last set up, first torn down). */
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
