// Composition root. This file builds the core services, starts the features that are on and handles
// the Electron app lifecycle. Features are in src/features/<id>/. They talk only through the services below.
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

// The app must set the OS-specific switches before it is ready.
const platformInfo = detectPlatform();
prepareApp(platformInfo);

// This file is bundled to dist/main.js. words.json and hooks/ are in the project root.
const ROOT = path.join(__dirname, '..');

/** The tray tooltip. Example: "SlaveDriver: 2 working, 1 waiting for you, 1 done". */
function agentSummary(list: AgentInfo[]): string {
  const n = (s: AgentInfo['status']) => list.filter((a) => a.status === s).length;
  const parts = [
    n('working') && `${n('working')} working`,
    n('waiting') && `${n('waiting')} waiting for you`,
    list.filter((a) => a.status === 'done' && a.unread).length && `${list.filter((a) => a.status === 'done' && a.unread).length} done`,
  ].filter(Boolean);
  return `SlaveDriver: ${parts.length ? parts.join(', ') : list.length ? 'agents idle' : 'no agents'}`;
}

/** `--command=<id>` on a second launch runs that command. This is useful for shortcuts of the desktop environment. */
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
  const shortcuts = new ShortcutManager(commands, platform.shortcuts, () => config.config.shortcuts);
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
  // Palette sections: agent windows first, then one section for each feature (in FEATURES order), app last.
  commands.defineGroup({ id: AGENT_WINDOWS_GROUP, title: 'Agent windows', order: 0 });
  FEATURES.forEach((f, i) => commands.defineGroup({ id: f.id, title: f.title, order: 10 + i }));
  commands.defineGroup({ id: DEFAULT_GROUP, title: 'App', order: 1000 });

  // Write the settings of each feature into config.json. Then the user can find them easily.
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
    const id = commandArg(argv) ?? (argv.includes('--select-agent-area') ? 'area.select' : null);
    if (id) commands.run(id);
    // A second start without --command does nothing visible. Before, it drew the whip, and a toast
    // made it noisy: a dev watcher can start the app on each build. Use --command=<id> for actions.
    else console.log('Second start without --command: ignored.');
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
    // A save of features.json switches features on or off immediately.
    featureFlags.watch(() => {
      featureFlags.load();
      features.sync();
    });
    // When the toasts feature is off, messages go to system notifications (RULES.md N6).
    bus.on('notice', (n) => {
      if (!features.isActive('toasts')) platform.notifier.show({ title: n.title, body: n.text });
    });

    console.log(platform.describe().join('\n'));
    // On Linux, transparency is more reliable when the app makes the windows a short time after ready.
    setTimeout(() => {
      tray = new AppTray(commands, ROOT);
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

  // Before exit, dispose the features and stop the helpers of the platform layer (KWin cursor script).
  let cleanedUp = false;
  app.on('will-quit', (e) => {
    shortcuts.dispose();
    if (cleanedUp) return;
    e.preventDefault();
    cleanedUp = true;
    features.dispose();
    state.flush();
    tray?.dispose();
    // Cleanup is complete. Exit directly: a second app.quit() can get lost while windows still load.
    platform.stop().finally(() => app.exit(0));
  });
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => app.quit());
  // The app lives in the tray. A listener here stops Electron from quitting when the last window
  // closes.
  app.on('window-all-closed', () => {});
}

if (!app.requestSingleInstanceLock()) app.quit();
// "Quit" when no app runs (example: npm run dev makes sure that no old app is left): only exit.
else if (commandArg(process.argv) === 'app.quit') app.exit(0);
else run();
