import fs from 'fs';
import os from 'os';
import path from 'path';
import type { TokenCounts, UsageReport, UsageWindow } from './protocol';

/** The scanner does not read transcripts older than this. */
const MAX_AGE_MS = 7 * 24 * 3600_000;
const CHUNK = 1 << 20;

interface Entry {
  t: number;
  model: string;
  project: string;
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

interface FileState {
  offset: number;
  rest: string;
  /** Map from message id + request id to entry. A transcript writes one response as several lines. Count it once. */
  entries: Map<string, Entry>;
}

async function listJsonl(dir: string, depth: number): Promise<string[]> {
  let items: fs.Dirent[];
  try {
    items = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const it of items) {
    const p = path.join(dir, it.name);
    if (it.isFile() && it.name.endsWith('.jsonl')) out.push(p);
    else if (it.isDirectory() && depth > 1) out.push(...(await listJsonl(p, depth - 1)));
  }
  return out;
}

export const claudeProjectsDir = (): string =>
  path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * Reads token usage from the local transcripts (~/.claude/projects/<project>/<session>.jsonl).
 * Each assistant message records the tokens that it used. The scanner reads files incrementally.
 * When the panel opens again, the scanner reads only the lines added since the last scan.
 */
export class UsageScanner {
  private files = new Map<string, FileState>();
  private scanning: Promise<void> | null = null;

  constructor(private readonly dir = claudeProjectsDir()) {}

  /** Scans for new data, then gives the report. */
  async report(now = Date.now()): Promise<UsageReport> {
    if (!this.scanning) this.scanning = this.scan(now).finally(() => { this.scanning = null; });
    await this.scanning;
    return this.build(now, false);
  }

  /** Gives the data known now, without a wait for a scan. */
  snapshot(now = Date.now()): UsageReport {
    return this.build(now, !!this.scanning);
  }

  private async scan(now: number): Promise<void> {
    let projects: string[];
    try {
      projects = await fs.promises.readdir(this.dir);
    } catch {
      return;   // no Claude Code data on this computer
    }
    const seen = new Set<string>();
    for (const p of projects) {
      const pdir = path.join(this.dir, p);
      // Sessions are in the project folder. Subagents are in <session>/subagents/.
      for (const file of await listJsonl(pdir, 3)) {
        try {
          const st = await fs.promises.stat(file);
          if (now - st.mtimeMs > MAX_AGE_MS) continue;
          seen.add(file);
          await this.readNew(file, st.size, p);
        } catch { /* file was removed or cannot be read: skip it */ }
      }
    }
    for (const f of this.files.keys()) if (!seen.has(f)) this.files.delete(f);
  }

  private async readNew(file: string, size: number, projectDir: string): Promise<void> {
    let st = this.files.get(file);
    if (!st || size < st.offset) {
      st = { offset: 0, rest: '', entries: new Map() };
      this.files.set(file, st);
    }
    if (size === st.offset) return;
    const fh = await fs.promises.open(file, 'r');
    try {
      const buf = Buffer.alloc(CHUNK);
      while (st.offset < size) {
        const { bytesRead } = await fh.read(buf, 0, Math.min(CHUNK, size - st.offset), st.offset);
        if (!bytesRead) break;
        st.offset += bytesRead;
        const text = st.rest + buf.toString('utf8', 0, bytesRead);
        const lines = text.split('\n');
        st.rest = lines.pop() ?? '';
        for (const line of lines) this.parse(line, st, projectDir);
      }
    } finally {
      await fh.close();
    }
  }

  private parse(line: string, st: FileState, projectDir: string): void {
    // Fast filter first. Most lines have no token usage.
    if (!line.includes('"usage"') || !line.includes('"assistant"')) return;
    let o: any;
    try {
      o = JSON.parse(line);
    } catch {
      return;
    }
    const u = o?.message?.usage;
    const t = Date.parse(o?.timestamp);
    if (o?.type !== 'assistant' || !u || !Number.isFinite(t)) return;
    const key = `${o.message.id ?? ''}:${o.requestId ?? o.uuid ?? ''}`;
    st.entries.set(key, {
      t,
      model: String(o.message.model || 'unknown'),
      project: typeof o.cwd === 'string' ? path.basename(o.cwd.replace(/[\\/]+$/, '')) : projectDir,
      input: num(u.input_tokens),
      output: num(u.output_tokens),
      cacheWrite: num(u.cache_creation_input_tokens),
      cacheRead: num(u.cache_read_input_tokens),
    });
  }

  private build(now: number, partial: boolean): UsageReport {
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    const defs: Array<[string, number]> = [
      ['Last 5 hours', now - 5 * 3600_000],
      ['Today', midnight.getTime()],
      ['Last 7 days', now - MAX_AGE_MS],
    ];
    const windows: UsageWindow[] = defs.map(([label, since]) => {
      const totals: TokenCounts = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, requests: 0 };
      const projects = new Map<string, number>();
      const models = new Map<string, number>();
      for (const f of this.files.values()) {
        for (const e of f.entries.values()) {
          if (e.t < since) continue;
          totals.input += e.input;
          totals.output += e.output;
          totals.cacheWrite += e.cacheWrite;
          totals.cacheRead += e.cacheRead;
          totals.requests++;
          const all = e.input + e.output + e.cacheWrite + e.cacheRead;
          projects.set(e.project, (projects.get(e.project) ?? 0) + all);
          models.set(e.model, (models.get(e.model) ?? 0) + all);
        }
      }
      const top = (m: Map<string, number>, n: number) =>
        [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, tokens]) => ({ name, tokens }));
      return { label, since, totals, projects: top(projects, 5), models: top(models, 4) };
    });
    return { windows, files: this.files.size, scannedAt: now, partial, source: this.dir };
  }
}
