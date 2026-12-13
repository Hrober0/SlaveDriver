// Composition root: builds the core services, starts the enabled features and handles the Electron
// app lifecycle. Features live in src/features/<id>/ and only meet through the services below.
import { FeaturesStore } from '../core/features-store';
import { app } from 'electron';
import type { AgentInfo } from '../shared/agent-protocol';
import path from 'path';
import { AgentArea } from '../core/agent-area';
import { CommandRegistry } from '../core/commands';
import { ConfigStore } from '../core/config-store';
import { EventBus } from '../core/event-bus';
import { FeatureHost, type AppServices } from '../core/feature';
import { MascotModel } from '../core/mascot-model';
import { ShortcutManager } from '../core/shortcuts';
import { StateStore } from '../core/state-store';
import { AppTray } from '../core/tray';
import { WordsStore } from '../core/words-store';
import { FEATURES } from '../features';
import { AGENT_WINDOWS_GROUP } from '../features/agents';
import { DEFAULT_GROUP } from '../core/commands';
import { createPlatform, prepareApp } from '../platform';
import { detectPlatform } from '../platform/info';
import { appCommands } from './app-commands';

// OS-specific switches must be set before the app is ready.
const platformInfo = detectPlatform();
prepareApp(platformInfo);

// Bundled to dist/main.js; words.json and hooks/ sit in the project root.
const ROOT = path.join(__dirname, '..');

/** Tray tooltip, e.g. "SlaveDriver: 2 working, 1 waiting for you, 1 done". */
function agentSummary(list: AgentInfo[]): string {
  const n = (s: AgentInfo['status']) => list.filter((a) => a.status === s).length;
  const parts = [
    n('working') && `${n('working')} working`,
    n('waiting') && `${n('waiting')} waiting for you`,
    list.filter((a) => a.status === 'done' && a.unread).length && `${list.filter((a) => a.status === 'done' && a.unread).length} done`,
  ].filter(Boolean);
  return `SlaveDriver: ${parts.length ? parts.join(', ') : list.length ? 'agents idle' : 'no agents'}`;
}

/** `--command=<id>` on a second launch runs that command (handy for desktop-environment shortcuts). */
const commandArg = (argv: string[]): string | undefined =>
  argv.find((a) => a.startsWith('--command='))?.slice('--command='.length);

function run(): void {
  const userData = app.getPath('userData');
  const bus = new EventBus();
  const config = new ConfigStore(path.join(userData, 'config.json'));
  const featureFlags = new FeaturesStore(path.join(userData, 'features.json'), FEATURES);
  const state = new StateStore(path.join(userData, 'state.json'));
  const words = new WordsStore(path.join(ROOT, 'words.json'));
  const platform = createPlatform(userData, platformInfo);
  const commands = new CommandRegistry((id) => config.config.shortcuts[id] || undefined);
  const shortcuts = new ShortcutManager(commands, platform.hotkeys, () => config.config.shortcuts);
  const area = new AgentArea(config, bus);

  let services: AppServices;
  const features = new FeatureHost(
    FEATURES,
    () => services,
    () => featureFlags.current,
    () => {
      shortcuts.rebind();
      bus.emit('features:changed');
      bus.emit('commands:changed');
    },
  );
  // Palette sections: agent windows first, then one per feature (in FEATURES order), app last.
  commands.defineGroup({ id: AGENT_WINDOWS_GROUP, title: 'Agent windows', order: 0 });
  FEATURES.forEach((f, i) => commands.defineGroup({ id: f.id, title: f.title, order: 10 + i }));
  commands.defineGroup({ id: DEFAULT_GROUP, title: 'App', order: 1000 });

  // Write every feature's settings into config.json so they are easy to find.
  for (const f of FEATURES) if (f.configDefaults) config.defineSection(f.id, f.configDefaults);

  let tray: AppTray | null = null;
  const reload = () => {
    config.load();
    featureFlags.load();
    words.load();
    features.sync();
    shortcuts.rebind();
    bus.emit('config:changed');
    bus.emit('commands:changed');
  };

  app.on('second-instance', (_e, argv) => {
    const id = commandArg(argv) ?? (argv.includes('--select-target') ? 'area.select' : null);
    if (id) commands.run(id);
    // A bare second launch (double-clicked launcher, a dev restart racing the old instance) used to
    // draw the whip. It only says the app is already running now; use --command=<id> for actions.
    else bus.emit('notify', { title: 'SlaveDriver is already running', text: 'Ctrl+Alt+Space opens the commands.' });
  });

  app.whenReady().then(() => {
    config.load();
    featureFlags.load(config.legacyFeatures);
    words.load();
    void platform.start();
    const mascot = new MascotModel(area, bus, state);
    services = {
      config, state, words, commands, bus, area, mascot,
      platform,
      locateCursor: () => platform.cursor.position(),
      isActive: (id) => features.isActive(id),
      paths: { root: ROOT, dist: __dirname, userData },
    };
    commands.register(...appCommands(services, features, featureFlags.filePath, reload));
    words.watch(() => bus.emit('config:changed'));
    // Saving features.json switches features on/off right away.
    featureFlags.watch(() => {
      featureFlags.load();
      features.sync();
    });
    // Without toasts, notices become system notifications.
    bus.on('notify', (n) => {
      if (!features.isActive('toasts')) platform.notifier.show({ title: n.title, body: n.text });
    });

    console.log(platform.describe().join('\n'));
    // Linux transparency is more reliable when the windows are created slightly after ready.
    setTimeout(() => {
      tray = new AppTray(commands);
      bus.on('commands:changed', () => tray?.render());
      bus.on('agents:changed', (list) => tray?.setToolTip(agentSummary(list)));
      features.sync();
      shortcuts.rebind();
      tray.render();
      const bound = Object.entries(config.config.shortcuts).filter(([, k]) => k).map(([id, k]) => `${k} = ${id}`);
      console.log(`SlaveDriver ready. ${bound.join(', ')}`);
      console.log(`Config: ${config.filePath}`);
      const first = commandArg(process.argv);
      if (first) commands.run(first);
    }, platform.windows.startupDelayMs);
  });

  // Tear features down and stop platform helpers (KWin cursor script) before exiting.
  let cleanedUp = false;
  app.on('will-quit', (e) => {
    shortcuts.dispose();
    if (cleanedUp) return;
    e.preventDefault();
    cleanedUp = true;
    features.dispose();
    state.flush();
    tray?.dispose();
    // Cleanup is done: exit directly (a second app.quit() can be swallowed while windows are still loading).
    platform.stop().finally(() => app.exit(0));
  });
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => app.quit());
  // The app lives in the tray. Having any listener here stops Electron from quitting when the last
  // window closes.
  app.on('window-all-closed', () => {});
}

if (!app.requestSingleInstanceLock()) app.quit();
// "Quit" with nothing running (e.g. npm run dev making sure no old app is left): just exit.
else if (commandArg(process.argv) === 'app.quit') app.exit(0);
else run();
