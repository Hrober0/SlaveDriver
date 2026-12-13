import { spawn, type SpawnOptions } from 'child_process';
import fs from 'fs';
import path from 'path';
import { shell } from 'electron';
import type { PlatformInfo } from './info';
import type { Launcher } from './types';

const RUN_TIMEOUT_MS = 15000;

/** Runs a detached child process. Resolves with an error text if it failed, or null if it worked. */
function runChecked(cmd: string, args: string[], opts: SpawnOptions, label: string): Promise<string | null> {
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const finish = (r: string | null) => { if (!done) { done = true; resolve(r); } };
    try {
      const child = spawn(cmd, args, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout?.on('data', (d) => { out += d; });
      child.stderr?.on('data', (d) => { out += d; });
      child.on('error', (e) => finish(`Could not run ${label}: ${e.message}`));
      child.on('exit', (code) => finish(code === 0 ? null : `${label} failed (exit ${code})${out.trim() ? `: ${out.trim().slice(0, 200)}` : ''}`));
      // An editor CLI usually gives the work to the running editor and exits quickly. This timeout stops the wait if it does not exit.
      setTimeout(() => { child.unref(); finish(null); }, RUN_TIMEOUT_MS).unref();
    } catch (e) {
      finish((e as Error).message);
    }
  });
}

abstract class BaseLauncher implements Launcher {
  abstract readonly name: string;
  abstract openFolderWith(cli: string, folder: string): Promise<string | null>;

  openPath(p: string): void {
    void shell.openPath(p);
  }

  revealInFolder(p: string): void {
    shell.showItemInFolder(p);
  }
}

/** Finds a program on PATH with the cmd.exe rules (PATHEXT). Returns its full path. */
function whichWindows(cmd: string): string | null {
  if (path.isAbsolute(cmd)) return fs.existsSync(cmd) ? cmd : null;
  const exts = (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  const names = path.extname(cmd) ? [cmd] : exts.map((e) => cmd + e.toLowerCase());
  for (const dir of (process.env.PATH || '').split(';').filter(Boolean)) {
    for (const n of names) {
      const full = path.join(dir.replace(/^"|"$/g, ''), n);
      try { if (fs.statSync(full).isFile()) return full; } catch { /* keep looking */ }
    }
  }
  return null;
}

/**
 * Editor CLIs on Windows are .cmd scripts. These scripts run only through cmd.exe. The launcher
 * must start them by full path. If the launcher starts a script by its bare name, %~dp0 in the
 * script points at the wrong folder (a cmd.exe quirk). Then, for example, code.cmd of VS Code
 * cannot find Code.exe.
 */
class WindowsLauncher extends BaseLauncher {
  readonly name = 'windows (cmd.exe, full paths)';

  async openFolderWith(cli: string, folder: string): Promise<string | null> {
    const full = whichWindows(cli);
    if (!full) return `"${cli}" was not found on PATH (config.json agents.editors).`;
    // cmd.exe interprets these characters even inside quotes.
    if (/["%^&|<>]/.test(full + folder)) return 'The path has characters that cannot be passed to cmd.exe safely.';
    const native = path.normalize(folder);
    return runChecked(`"${full}" "${native}"`, [], { shell: true, windowsHide: true }, path.basename(full));
  }
}

/** Launcher for Linux and macOS. It uses no shell and passes the arguments unchanged. */
class PosixLauncher extends BaseLauncher {
  readonly name = 'posix (no shell)';

  openFolderWith(cli: string, folder: string): Promise<string | null> {
    return runChecked(cli, [folder], {}, cli);
  }
}

export const createLauncher = (info: PlatformInfo): Launcher =>
  info.os === 'windows' ? new WindowsLauncher() : new PosixLauncher();
