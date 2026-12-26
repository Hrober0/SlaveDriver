// `npm run dev`: builds again on each save and applies the change to the running app.
//  - main/preload changed  -> the app restarts
//  - renderer page changed -> its windows reload (no restart)
import { spawn } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { basename, extname } from 'path';
import { context } from 'esbuild';
import { createRequire } from 'module';
import { copyPages, targets } from './build.mjs';

const electron = createRequire(import.meta.url)('electron');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;   // VS Code terminals set it. It makes Electron run as plain Node.
const extra = process.argv.slice(2);

let app = null;
// The window placer needs X11 (XWayland in a Wayland session). Electron 38 and later use Wayland by default.
const flags = process.platform === 'linux' ? ['--ozone-platform=x11'] : [];
const launch = (...args) => spawn(electron, [...flags, '.', ...args], { env, stdio: args.length ? 'ignore' : 'inherit' });

/**
 * Asks an app that this script does not track to quit (started with npm start, or started again by
 * "Restart SlaveDriver"). Then the launch below starts a new app. Without this, the launch only
 * reaches the old app as a second instance.
 */
function quitUntracked() {
  return new Promise((resolve) => {
    const q = launch('--command=app.quit');
    q.on('exit', () => setTimeout(resolve, 1200));   // the old app completes its cleanup in this time
  });
}

async function start() {
  await quitUntracked();
  app = launch(...extra);
  app.on('exit', (code) => {
    if (app && !restarting) {
      console.log(`[dev] app exited (${code}); save a file to start it again`);
      app = null;
    }
  });
}

let restarting = false;
async function restart() {
  if (!app) return start();
  restarting = true;
  const old = app;
  const exited = new Promise((r) => old.once('exit', r));
  launch('--command=app.quit');          // clean quit: features clean up, the KWin script unloads
  const t = setTimeout(() => old.kill(), 3000);
  await exited;
  clearTimeout(t);
  restarting = false;
  console.log('[dev] restarting app');
  start();
}

/** The JS and CSS files that a build target writes (source maps excluded). */
const outputsOf = (t) => t.outfile ? [t.outfile]
  : t.entryPoints.map((e) => `${t.outdir}/${basename(e, extname(e))}`).flatMap((b) => [`${b}.js`, `${b}.css`]);
const hashes = new Map();
/**
 * True if the build output of `t` differs from the last build. A change to comments only gives the
 * same output, so it does not restart the app or reload windows.
 */
function outputChanged(t) {
  const h = createHash('sha1');
  for (const f of outputsOf(t)) if (existsSync(f)) h.update(f).update(readFileSync(f));
  const digest = h.digest('hex');
  const changed = hashes.get(t) !== digest;
  hashes.set(t, digest);
  return changed;
}

const reloadWindows = () => { if (app) launch('--command=app.reloadWindows'); };

// The app starts when each target has built for the first time.
let initialBuilds = targets.length;
let timer = null;
let pending = new Set();
/** Combines builds that finish at the same time into one restart or reload. */
const changed = (kind) => {
  if (initialBuilds > 0) {
    if (--initialBuilds === 0) start();
    return;
  }
  pending.add(kind);
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const kinds = pending;
    pending = new Set();
    await copyPages();
    if (kinds.has('main')) await restart();
    else { console.log('[dev] reloading windows'); reloadWindows(); }
  }, 150);
};

await copyPages();
for (const t of targets) {
  const kind = t.platform === 'node' ? 'main' : 'renderer';
  const ctx = await context({
    ...t,
    plugins: [{
      name: 'dev-notify',
      setup(b) {
        b.onEnd((r) => {
          if (r.errors.length) return console.log('[dev] build failed; app left as is');
          if (outputChanged(t) || initialBuilds > 0) changed(kind);
        });
      },
    }],
  });
  await ctx.watch();
}
console.log('[dev] watching src/ (Ctrl+C to stop)');
process.on('SIGINT', () => { if (app) launch('--command=app.quit'); setTimeout(() => process.exit(0), 500); });
