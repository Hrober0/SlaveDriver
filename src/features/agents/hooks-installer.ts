import fs from 'fs';
import os from 'os';
import path from 'path';

/** Marks the entries of the app in the Claude Code settings. The app can then update or remove them later. */
const MARKER = '--slavedriver';

/** The Claude Code events that the hook listens to, with tool matchers where necessary. */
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

/** User-level settings. They apply to every Claude Code session (terminal and every editor window). */
export const claudeSettingsFile = (): string =>
  path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json');

const ours = (h: Handler) => typeof h.command === 'string' && h.command.includes(MARKER);

function read(file: string): Record<string, unknown> {
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, 'utf8');
  if (!text.trim()) return {};
  const json = JSON.parse(text);  // throws on a broken file: the app never overwrites a file that it cannot read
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

/** Removes the handlers of the app. Also removes groups and events that are then empty. */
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

/** The commands of the handlers of the app, as they are in the settings file now. */
function installedCommands(): string[] {
  try {
    const hooks = (read(claudeSettingsFile()).hooks || {}) as HooksSection;
    return Object.values(hooks).flatMap((gs) => (Array.isArray(gs) ? gs : []))
      .flatMap((g) => g.hooks?.filter(ours).map((h) => h.command as string) ?? []);
  } catch {
    return [];
  }
}

export function hooksInstalled(): boolean {
  return installedCommands().length > 0;
}

/**
 * The hook command. The hook script runs on the Electron of the app in Node mode
 * (ELECTRON_RUN_AS_NODE=1). So the hook works on computers without Node.js. It also works when
 * Node.js is not on the PATH of the shell that Claude Code uses for hooks.
 * Claude Code runs hook commands with sh (Linux, macOS) or Git Bash (Windows). Both accept the
 * `NAME=value command` form, forward slashes and double quotes.
 */
export function hookCommand(hookScript: string, runtime: string): string {
  const unix = (p: string) => p.replace(/\\/g, '/');
  return `ELECTRON_RUN_AS_NODE=1 "${unix(runtime)}" "${unix(hookScript)}" ${MARKER}`;
}

/** True if the hooks of the app are installed with a different command (old format, or the app moved). */
export function hooksOutdated(command: string): boolean {
  const cmds = installedCommands();
  return cmds.length > 0 && cmds.some((c) => c !== command);
}

/** Adds (or updates) the hooks of the app in ~/.claude/settings.json. All other content stays the same. */
export function installHooks(command: string): string {
  const file = claudeSettingsFile();
  const settings = read(file);
  const hooks = strip((settings.hooks || {}) as HooksSection);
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
