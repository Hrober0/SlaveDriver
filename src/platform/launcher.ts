import { spawn, type SpawnOptions } from 'child_process';
import fs from 'fs';
import path from 'path';
import { shell } from 'electron';
import type { PlatformInfo } from './info';
import type { Launcher } from './types';

const RUN_TIMEOUT_MS = 15000;

/** Runs a detached child and resolves with an error text if it failed, null if it worked. */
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
      // Editors' CLIs hand off to the running app and exit fast; don't wait forever if one doesn't.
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

/** Finds a command on PATH the way cmd.exe would (PATHEXT), returning its full path. */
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
 * Editor CLIs on Windows are .cmd scripts, which only run through cmd.exe. They must be started by
 * full path: started by bare name, a script's %~dp0 points at the wrong folder (cmd.exe quirk) and
 * e.g. VS Code's code.cmd can't find Code.exe.
 */
class WindowsLauncher extends BaseLauncher {
  readonly name = 'windows (cmd.exe, full paths)';

  async openFolderWith(cli: string, folder: string): Promise<string | null> {
    const full = whichWindows(cli);
    if (!full) return `"${cli}" was not found on PATH (config.json agents.editors).`;
    // cmd.exe would interpret these even inside quotes.
    if (/["%^&|<>]/.test(full + folder)) return 'The path has characters that cannot be passed to cmd.exe safely.';
    const native = path.normalize(folder);
    return runChecked(`"${full}" "${native}"`, [], { shell: true, windowsHide: true }, path.basename(full));
  }
}

/** Linux and macOS: no shell, arguments passed as-is. */
class PosixLauncher extends BaseLauncher {
  readonly name = 'posix (no shell)';

  openFolderWith(cli: string, folder: string): Promise<string | null> {
    return runChecked(cli, [folder], {}, cli);
  }
}

export const createLauncher = (info: PlatformInfo): Launcher =>
  info.os === 'windows' ? new WindowsLauncher() : new PosixLauncher();
