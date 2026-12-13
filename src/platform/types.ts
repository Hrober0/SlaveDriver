// The interfaces of the platform layer. Features and core code use only these interfaces for all
// behaviour that differs between operating systems or desktops. The implementations are next to
// this file. createPlatform() picks them once at startup. To support a new system, add an
// implementation, not an `if`.
import type { BrowserWindow, Rectangle } from 'electron';
import type { Point } from '../shared/geometry';
import type { PlatformInfo } from './info';

export interface CursorProvider {
  /** Global cursor position in DIP. Always gives a value. Without new data, it gives the last known position. */
  position(): Point;
  /**
   * False where the OS hides the pointer from the app when the pointer leaves the app windows
   * (Wayland without a compositor helper). Then a window that captures the pointer reports the
   * position through `hint`.
   */
  readonly global: boolean;
  /** Takes a position that a window of the app saw (for example, during a drag with pointer capture). */
  hint(p: Point): void;
  readonly name: string;
}

export interface WindowPlacer {
  /**
   * Keeps `win` at `bounds()` when the window shows. Some window managers (KWin with XWayland)
   * place new windows themselves and ignore the requested position.
   */
  pinOnShow(win: BrowserWindow, bounds: () => Rectangle, onPinned?: () => void): void;
  /** Moves a window, for example on every frame of a drag. Can merge calls where a move is slow. */
  move(win: BrowserWindow, bounds: Rectangle): void;
  /** Delay before the app creates transparent windows after app ready. Linux transparency needs it. */
  readonly startupDelayMs: number;
  /** True if a window can take clicks and never take keyboard focus. False on Linux. */
  readonly focuslessClicks: boolean;
  /**
   * True if a window can ignore clicks and still get pointer moves (`setIgnoreMouseEvents(true,
   * { forward: true })`). Windows and macOS: true. Linux: false.
   */
  readonly forwardsPointer: boolean;
  readonly name: string;
}

export type ShortcutResult = 'ok' | 'taken' | 'invalid' | 'unsupported';

export interface GlobalShortcuts {
  register(accelerator: string, fn: () => void): ShortcutResult;
  unregisterAll(): void;
  /** False where shortcuts cannot work. Then use the `--command=<id>` launcher fallback. */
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
   * Runs `cli folder` (the command line of an editor). Resolves with the reason of a failure, or null.
   * The launcher does the PATH lookup, the shell and the quoting for each OS.
   */
  openFolderWith(cli: string, folder: string): Promise<string | null>;
  /** Opens a file or folder with the default program of the system. */
  openPath(p: string): void;
  revealInFolder(p: string): void;
  readonly name: string;
}

/** Questions about the process tree, for example "is the editor window of this agent still open?". */
export interface Processes {
  readonly name: string;
  /** True if the process exists (pid reuse is not detected). Fast. */
  alive(pid: number): boolean;
  /**
   * Walks up from `from`. Returns the process on that path whose parent is `ancestor`, or null.
   * Example: the window process (extension host) below the main process of the editor. Slow: it
   * lists all processes.
   */
  childOnPath(from: number, ancestor: number): Promise<number | null>;
}

export interface Platform {
  readonly info: PlatformInfo;
  readonly cursor: CursorProvider;
  readonly windows: WindowPlacer;
  readonly shortcuts: GlobalShortcuts;
  readonly notifier: Notifier;
  readonly launcher: Launcher;
  readonly processes: Processes;
  /** Starts the background helpers (KWin cursor script, and others). */
  start(): Promise<void>;
  /** Stops the background helpers. Resolves when the cleanup is complete. */
  stop(): Promise<void>;
  /** Gives one line per service. Each line names the active implementation. */
  describe(): string[];
}

/** Function that returns the global cursor position. It always gives a value. */
export type CursorLocator = () => Point;
