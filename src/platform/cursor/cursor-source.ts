import { screen } from 'electron';
import type { Point } from '../../shared/geometry';
import type { CursorProvider } from '../types';

/** A source that can know the global cursor position. */
export interface CursorSource {
  /** Global screen position in DIP, or null if this source does not know it now. */
  position(): Point | null;
}

/** The cursor ignores hints older than this value. The drag that gave them has ended. */
const HINT_TTL_MS = 150;

/**
 * Gets the cursor position from these sources, in this order:
 * 1. The helper sources (for example, KWin).
 * 2. A recent position that a window of the app saw. Only where the OS hides the pointer from the app.
 * 3. The position that Electron sees.
 */
export class CompositeCursor implements CursorProvider {
  private lastHint: { p: Point; at: number } | null = null;

  constructor(
    readonly name: string,
    private readonly sources: CursorSource[],
    private readonly isGlobal: () => boolean,
  ) {}

  get global(): boolean {
    return this.isGlobal();
  }

  hint(p: Point): void {
    this.lastHint = { p, at: Date.now() };
  }

  position(): Point {
    for (const s of this.sources) {
      const p = s.position();
      if (p) return p;
    }
    if (!this.global && this.lastHint && Date.now() - this.lastHint.at < HINT_TTL_MS) return this.lastHint.p;
    return screen.getCursorScreenPoint();
  }
}
