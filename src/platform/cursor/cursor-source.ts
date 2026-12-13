import { screen } from 'electron';
import type { Point } from '../../shared/geometry';
import type { CursorProvider } from '../types';

/** Something that may know where the global cursor is. */
export interface CursorSource {
  /** Global screen position in DIP, or null if this source can't tell right now. */
  position(): Point | null;
}

/** Hints older than this are ignored: the drag that produced them has ended. */
const HINT_TTL_MS = 150;

/**
 * Asks the helper sources in order (e.g. KWin), then, where the OS hides the pointer from us,
 * a recent position one of our windows saw, and finally Electron's own view.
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
