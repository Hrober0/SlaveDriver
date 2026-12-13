// The platform seams. Features and core code use only these interfaces for anything that differs
// between operating systems or desktops; implementations live next to this file and are picked once
// at startup by createPlatform(). To support a new system, add an implementation, not an `if`.
import type { BrowserWindow, Rectangle } from 'electron';
import type { Point } from '../shared/geometry';
import type { PlatformInfo } from './info';

export interface CursorProvider {
  /** Global cursor position in DIP. Always answers (falls back to the last known position). */
  position(): Point;
  /**
   * False where the OS hides the pointer from us once it leaves our windows (Wayland without a
   * compositor helper). Windows that capture the pointer should then report it via `hint`.
   */
  readonly global: boolean;
  /** A position seen by one of our windows (e.g. during a pointer-captured drag). */
  hint(p: Point): void;
  readonly name: string;
}

export interface WindowPlacer {
  /**
   * Keeps `win` at `bounds()` when it is shown: some window managers (KWin with XWayland) place
   * new windows themselves and ignore the requested position.
   */
  pinOnShow(win: BrowserWindow, bounds: () => Rectangle, onPinned?: () => void): void;
  /** Moves a window, e.g. every frame of a drag. May coalesce calls where moving is expensive. */
  move(win: BrowserWindow, bounds: Rectangle): void;
  /** Delay before creating transparent windows after app ready (Linux transparency needs it). */
  readonly startupDelayMs: number;
  /** Can a window take clicks without ever taking keyboard focus? (Not on Linux.) */
  readonly focuslessClicks: boolean;
  readonly name: string;
}

export type HotkeyResult = 'ok' | 'taken' | 'invalid' | 'unsupported';

export interface Hotkeys {
  register(accelerator: string, fn: () => void): HotkeyResult;
  unregisterAll(): void;
  /** False where global shortcuts can't work; use the `--command=<id>` launcher fallback. */
  readonly supported: boolean;
  readonly name: string;
}

export interface NoticeOptions {
  title: string;
  body: string;
  silent?: boolean;
  onClick?: () => void;
}

export interface Notifier {
  readonly supported: boolean;
  show(n: NoticeOptions): void;
  readonly name: string;
}

export interface Launcher {
  /**
   * Runs `cli folder` (an editor's command line). Resolves with why it failed, or null.
   * Handles PATH lookup, shells and quoting per OS.
   */
  openFolderWith(cli: string, folder: string): Promise<string | null>;
  /** Opens a file or folder with the system's default app. */
  openPath(p: string): void;
  revealInFolder(p: string): void;
  readonly name: string;
}

/** Process tree questions, e.g. "is the editor window this agent ran in still open?". */
export interface Processes {
  readonly name: string;
  /** The process exists (pid reuse aside). Cheap. */
  alive(pid: number): boolean;
  /**
   * Walks up from `from` and returns the process on that path whose parent is `ancestor` (e.g. the
   * per-window extension host below the editor's main process), or null. Slow: lists all processes.
   */
  childOnPath(from: number, ancestor: number): Promise<number | null>;
}

export interface Platform {
  readonly info: PlatformInfo;
  readonly cursor: CursorProvider;
  readonly windows: WindowPlacer;
  readonly hotkeys: Hotkeys;
  readonly notifier: Notifier;
  readonly launcher: Launcher;
  readonly processes: Processes;
  /** Starts background helpers (KWin cursor script, ...). */
  start(): Promise<void>;
  /** Stops them; resolves when cleaned up. */
  stop(): Promise<void>;
  /** One line per service: which implementation is active. */
  describe(): string[];
}

/** Function returning the global cursor position, always answering. */
export type CursorLocator = () => Point;
