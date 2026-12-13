// Keeps OS-specific code in the platform layer (src/platform/, RULES.md P1). Tests platform detection.
// `npm run check` runs this script.
import { build } from 'esbuild';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { pathToFileURL } from 'url';
import os from 'os';

// APIs that differ between operating systems. Code must use the platform layer for them.
const FORBIDDEN = [
  [/process\.platform/, 'process.platform (use platform.info)'],
  [/\b(XDG_[A-Z_]+|WAYLAND_DISPLAY)\b/, 'desktop env variables (use platform.info)'],
  [/\bglobalShortcut\b/, 'globalShortcut (use platform.shortcuts)'],
  [/\bNotification\b.*from 'electron'|import \{[^}]*\bNotification\b[^}]*\} from 'electron'/, 'Electron Notification (use platform.notifier)'],
  [/from 'child_process'/, 'child_process (use platform.launcher)'],
  [/import \{[^}]*\bshell\b[^}]*\} from 'electron'/, 'Electron shell (use platform.launcher)'],
  [/getCursorScreenPoint/, 'getCursorScreenPoint (use platform.cursor)'],
];

const files = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(p) ? [p] : [];
});

let failed = false;
for (const file of files('src')) {
  if (file.replace(/\\/g, '/').startsWith('src/platform/')) continue;
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    for (const [re, what] of FORBIDDEN) {
      if (re.test(line)) {
        console.error(`${file}:${i + 1}: ${what}`);
        failed = true;
      }
    }
  });
}

// Platform detection is a pure function. Test it for each supported system.
const out = join(os.tmpdir(), `sd-platform-info-${process.pid}.mjs`);
await build({ entryPoints: ['src/platform/info.ts'], outfile: out, bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
const { detectPlatform } = await import(pathToFileURL(out).href);
const cases = [
  [{}, 'win32', { os: 'windows', display: 'win32', desktop: 'none' }],
  [{}, 'darwin', { os: 'mac', display: 'quartz', desktop: 'none' }],
  [{ XDG_SESSION_TYPE: 'wayland', XDG_CURRENT_DESKTOP: 'KDE' }, 'linux', { os: 'linux', display: 'wayland', desktop: 'kde' }],
  [{ WAYLAND_DISPLAY: 'wayland-0', XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' }, 'linux', { os: 'linux', display: 'wayland', desktop: 'gnome' }],
  [{ XDG_SESSION_TYPE: 'x11', DISPLAY: ':0', XDG_CURRENT_DESKTOP: 'XFCE' }, 'linux', { os: 'linux', display: 'x11', desktop: 'other' }],
  [{ DISPLAY: ':1', DESKTOP_SESSION: 'plasma-kde' }, 'linux', { os: 'linux', display: 'x11', desktop: 'kde' }],
];
for (const [env, plat, want] of cases) {
  const got = detectPlatform(env, plat);
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    console.error(`detectPlatform(${JSON.stringify(env)}, ${plat}) = ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    failed = true;
  }
}

if (failed) process.exit(1);
console.log(`platform check ok (${cases.length} detection cases)`);
