// `npm run dev`: rebuild on save and apply it to the running app.
//  - main/preload changed  -> the app restarts
//  - renderer page changed -> its windows reload in place (no restart)
import { spawn } from 'child_process';
import { context } from 'esbuild';
import { createRequire } from 'module';
import { copyPages, targets } from './build.mjs';

const electron = createRequire(import.meta.url)('electron');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;   // set by VS Code terminals; turns Electron into plain Node
const extra = process.argv.slice(2);

let app = null;
const launch = (...args) => spawn(electron, ['.', ...args], { env, stdio: args.length ? 'ignore' : 'inherit' });

/**
 * Asks an app we don't track (started with npm start, or relaunched by "Restart SlaveDriver") to
 * quit, so our launch below starts a fresh app instead of poking the old one as a second instance.
 */
function quitUntracked() {
  return new Promise((resolve) => {
    const q = launch('--command=app.quit');
    q.on('exit', () => setTimeout(resolve, 1200));   // the old app finishes its cleanup meanwhile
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
  launch('--command=app.quit');          // graceful: features clean up, KWin script unloads
  const t = setTimeout(() => old.kill(), 3000);
  await exited;
  clearTimeout(t);
  restarting = false;
  console.log('[dev] restarting app');
  start();
}

const reloadWindows = () => { if (app) launch('--command=app.reloadWindows'); };

// The app starts once every target has built for the first time.
let initialBuilds = targets.length;
let timer = null;
let pending = new Set();
/** Coalesce rebuilds that finish together into one restart/reload. */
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
        b.onEnd((r) => { if (!r.errors.length) changed(kind); else console.log('[dev] build failed; app left as is'); });
      },
    }],
  });
  await ctx.watch();
}
console.log('[dev] watching src/ (Ctrl+C to stop)');
process.on('SIGINT', () => { if (app) launch('--command=app.quit'); setTimeout(() => process.exit(0), 500); });
