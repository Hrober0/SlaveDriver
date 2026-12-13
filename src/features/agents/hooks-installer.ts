import fs from 'fs';
import os from 'os';
import path from 'path';

/** Marks our entries in Claude Code's settings so they can be updated or removed later. */
const MARKER = '--slavedriver';

/** Claude Code events we listen to, with tool matchers where needed. */
const EVENTS: Array<{ event: string; matcher?: string }> = [
  { event: 'SessionStart' },
  { event: 'UserPromptSubmit' },
  { event: 'PreToolUse', matcher: 'AskUserQuestion|ExitPlanMode' },
  { event: 'Notification' },
  { event: 'Stop' },
  { event: 'SessionEnd' },
];

interface Handler { type: string; command?: string; [k: string]: unknown }
interface Group { matcher?: string; hooks?: Handler[]; [k: string]: unknown }
type HooksSection = Record<string, Group[]>;

/** User-level settings: applies to every Claude Code session (terminal and every VS Code window). */
export const claudeSettingsFile = (): string =>
  path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json');

const ours = (h: Handler) => typeof h.command === 'string' && h.command.includes(MARKER);

function read(file: string): Record<string, unknown> {
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, 'utf8');
  if (!text.trim()) return {};
  const json = JSON.parse(text);  // throws on a broken file: we never overwrite what we can't read
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('settings.json is not a JSON object');
  return json;
}

function write(file: string, json: Record<string, unknown>): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.slavedriver-backup`);
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(json, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

/** Removes our handlers; drops groups and events left empty. */
function strip(hooks: HooksSection): HooksSection {
  const out: HooksSection = {};
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) { out[event] = groups; continue; }
    const kept = groups
      .map((g) => (Array.isArray(g.hooks) ? { ...g, hooks: g.hooks.filter((h) => !ours(h)) } : g))
      .filter((g) => !Array.isArray(g.hooks) || g.hooks.length > 0);
    if (kept.length) out[event] = kept;
  }
  return out;
}

export function hooksInstalled(): boolean {
  try {
    const hooks = (read(claudeSettingsFile()).hooks || {}) as HooksSection;
    return Object.values(hooks).some((gs) => Array.isArray(gs) && gs.some((g) => g.hooks?.some(ours)));
  } catch {
    return false;
  }
}

/** Adds (or refreshes) our hooks in ~/.claude/settings.json. Keeps everything else as it was. */
export function installHooks(hookScript: string): string {
  const file = claudeSettingsFile();
  const settings = read(file);
  const hooks = strip((settings.hooks || {}) as HooksSection);
  // Forward slashes and quotes work in Git Bash, PowerShell and sh alike.
  const command = `node "${hookScript.replace(/\\/g, '/')}" ${MARKER}`;
  for (const { event, matcher } of EVENTS) {
    const handler: Handler = { type: 'command', command, timeout: 10, async: true };
    (hooks[event] ||= []).push({ ...(matcher && { matcher }), hooks: [handler] });
  }
  settings.hooks = hooks;
  write(file, settings);
  return file;
}

export function uninstallHooks(): string {
  const file = claudeSettingsFile();
  const settings = read(file);
  if (!settings.hooks) return file;
  const hooks = strip(settings.hooks as HooksSection);
  if (Object.keys(hooks).length) settings.hooks = hooks;
  else delete settings.hooks;
  write(file, settings);
  return file;
}
