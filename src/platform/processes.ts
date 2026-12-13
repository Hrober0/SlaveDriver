import { execFile } from 'child_process';
import type { PlatformInfo } from './info';
import type { Processes } from './types';

const LIST_TIMEOUT_MS = 5000;

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: LIST_TIMEOUT_MS, windowsHide: true, maxBuffer: 8 << 20 }, (err, out) =>
      err ? reject(err) : resolve(String(out)));
  });
}

/** Parses "pid ppid" lines into a map from pid to parent pid. */
function parsePairs(text: string): Map<number, number> {
  const m = new Map<number, number>();
  for (const line of text.split(/\r?\n/)) {
    const [a, b] = line.trim().split(/\s+/).map(Number);
    if (Number.isInteger(a) && Number.isInteger(b)) m.set(a, b);
  }
  return m;
}

abstract class BaseProcesses implements Processes {
  abstract readonly name: string;
  protected abstract table(): Promise<Map<number, number>>;

  alive(pid: number): boolean {
    try {
      process.kill(pid, 0);
      return true;
    } catch (e) {
      return (e as NodeJS.ErrnoException).code === 'EPERM';   // the process exists but belongs to another user
    }
  }

  async childOnPath(from: number, ancestor: number): Promise<number | null> {
    let table: Map<number, number>;
    try {
      table = await this.table();
    } catch {
      return null;
    }
    let pid = from;
    for (let i = 0; i < 32; i++) {
      const parent = table.get(pid);
      if (parent === undefined || parent === pid) return null;
      if (parent === ancestor) return pid;
      pid = parent;
    }
    return null;
  }
}

/** Process table for Windows. One CIM query lists every process with its parent. The query takes about 1 s, so the app uses it rarely. */
class WindowsProcesses extends BaseProcesses {
  readonly name = 'powershell CIM';
  protected async table(): Promise<Map<number, number>> {
    return parsePairs(await run('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }',
    ]));
  }
}

class PosixProcesses extends BaseProcesses {
  readonly name = 'ps';
  protected async table(): Promise<Map<number, number>> {
    return parsePairs(await run('ps', ['-A', '-o', 'pid=,ppid=']));
  }
}

export const createProcesses = (info: PlatformInfo): Processes =>
  info.os === 'windows' ? new WindowsProcesses() : new PosixProcesses();
