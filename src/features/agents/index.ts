import path from 'path';
import type { AgentAlert, AgentEvent, AgentInfo, AgentStatus } from '../../shared/agent-protocol';
import type { Command } from '../../core/commands';
import type { Feature, FeatureContext } from '../../core/feature';
import { AgentBusServer, discoveryFile } from './agent-bus-server';
import { focusAgentWindow } from './focus';
import { claudeSettingsFile, hookCommand, hooksInstalled, hooksOutdated, installHooks, uninstallHooks } from './hooks-installer';
import { AgentRegistry } from './registry';

export interface AgentsConfig {
  /** Preferred local port of the agent bus. If the port is taken, the agent bus uses a random port. */
  port: number;
  notifyWhenDone: boolean;
  notifyOnQuestion: boolean;
  /** Sound for system notifications. Toasts have their own setting, `toasts.sound`. */
  sound: boolean;
  /** System notifications. 'auto' means: only when the toasts feature is off. */
  systemNotifications: 'auto' | 'always' | 'never';
  /** Map from host app to CLI. The CLI gets the project folder and focuses the editor window. */
  editors: Record<string, string>;
  forgetAfterHours: number;
}

const MUTE_MS = 60 * 60 * 1000;
/** Palette section. It has one entry per agent that opens the editor window of the agent. */
export const AGENT_WINDOWS_GROUP = 'agents.windows';

const STATUS_BADGE: Record<AgentStatus, { label: string; color: string }> = {
  waiting: { label: 'needs you', color: 'yellow' },
  done: { label: 'done', color: 'green' },
  working: { label: 'working', color: 'blue' },
  idle: { label: 'idle', color: 'gray' },
  ended: { label: 'ended', color: 'gray' },
};

/** state.json key of the agent list that is kept through a restart of the app. */
const AGENTS_STATE_KEY = 'agents';

/** Interval of the search for closed editor windows. The agents of a closed editor window leave the list. */
const SWEEP_MS = 15_000;

/**
 * Knows the state of the agents in every editor window. Agents send agent events to the agent bus
 * (see src/shared/agent-protocol.ts). For Claude Code, a hook runs the adapter (hooks/claude-code.js).
 */
export const agentsFeature: Feature = {
  id: 'agents',
  title: 'Agent events',
  description: 'Tells you when agents in any editor window finish or need an answer; jump to them.',
  enabledByDefault: true,
  configDefaults: {
    port: 47777,
    notifyWhenDone: true,
    notifyOnQuestion: true,
    sound: true,
    systemNotifications: 'auto',
    editors: { vscode: 'code', cursor: 'cursor', windsurf: 'windsurf', 'vscode-insiders': 'code-insiders' },
    forgetAfterHours: 12,
  } satisfies AgentsConfig,
  activate(ctx) {
    new AgentsController(ctx);
  },
};

const ago = (ms: number): string => {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
};

class AgentsController {
  private readonly registry: AgentRegistry;
  private readonly server: AgentBusServer;
  private mutedUntil = 0;

  constructor(private readonly ctx: FeatureContext) {
    const s = ctx.subscriptions;
    this.registry = new AgentRegistry(
      {
        changed: (list) => {
          // Save at each change, so the list also survives a crash or a killed process.
          ctx.state.set(AGENTS_STATE_KEY, list);
          ctx.bus.emit('agents:changed', list);
          ctx.bus.emit('commands:changed');
        },
        alert: (a) => this.onAlert(a),
      },
      () => this.cfg.forgetAfterHours * 3600_000,
    );
    this.server = new AgentBusServer({
      event: (e) => this.onEvent(e),
      agents: () => this.registry.list(),
    });
    this.server.start(this.cfg.port).catch((e) => {
      console.error('Agent bus failed to start:', e);
      ctx.bus.emit('notice', { title: 'Agent events are off', text: `Could not open the local agent bus: ${(e as Error).message}` });
    });
    s.add(() => this.server.stop());
    // The agent list survives a restart of the app (state.json). The first sweep removes the agents
    // of closed editor windows and old agents.
    this.registry.restore(ctx.state.get<AgentInfo[]>(AGENTS_STATE_KEY) ?? []);
    this.registry.sweep((pid) => ctx.platform.processes.alive(pid));
    s.add(() => ctx.bus.emit('agents:changed', []));
    // Update "x min ago" at intervals. Remove agents whose editor window closed.
    const t = setInterval(() => ctx.bus.emit('agents:changed', this.registry.list()), 60_000);
    const sweep = setInterval(() => this.registry.sweep((pid) => ctx.platform.processes.alive(pid)), SWEEP_MS);
    s.add(() => { clearInterval(t); clearInterval(sweep); });
    this.registerCommands();
    this.refreshHooks();
  }

  /** The hook command for this app. The Electron of the app runs hooks/claude-code.js (see hookCommand). */
  private get hookCommand(): string {
    return hookCommand(path.join(this.ctx.paths.root, 'hooks', 'claude-code.js'), process.execPath);
  }

  /**
   * At start, the app writes installed hooks again if they have an old command (the `node` form, or
   * a moved app folder). Hooks that are not installed stay not installed.
   */
  private refreshHooks(): void {
    try {
      if (hooksOutdated(this.hookCommand)) {
        installHooks(this.hookCommand);
        console.log('Claude Code hooks updated to the current command.');
      }
    } catch (e) {
      console.error('Could not update Claude Code hooks:', (e as Error).message);
    }
  }

  private get cfg(): AgentsConfig {
    return this.ctx.config.section<AgentsConfig>('agents');
  }

  /** Sessions for which the app already tried the window lookup. The lookup lists every process, so one try is enough. */
  private readonly windowLookups = new Set<string>();

  private async onEvent(e: AgentEvent): Promise<void> {
    this.registry.apply(e);
    const id = `${e.source}:${e.sessionId}`;
    // Find the window process of the session while the sender still runs (the sender waits for the
    // reply). The window process is the child of the main process of the editor, on the path from
    // the sender up. In VS Code, it is the extension host, which lives as long as the editor window.
    if (!e.pid || !e.host?.pid || e.type === 'session-end' || this.windowLookups.has(id)) return;
    if (this.registry.get(id)?.windowPid) return;
    this.windowLookups.add(id);
    const win = await this.ctx.platform.processes.childOnPath(e.pid, e.host.pid);
    if (win) this.registry.setWindow(id, win);
  }

  private onAlert(a: AgentAlert): void {
    const want = a.kind === 'done' ? this.cfg.notifyWhenDone : this.cfg.notifyOnQuestion;
    if (!want || Date.now() < this.mutedUntil) return;
    this.ctx.bus.emit('agents:alert', a);
    const sys = this.cfg.systemNotifications;
    if (sys === 'always' || (sys === 'auto' && !this.ctx.isActive('toasts'))) this.systemNotification(a);
  }

  private systemNotification({ agent, kind }: AgentAlert): void {
    this.ctx.platform.notifier.show({
      title: `${agent.title} ${kind === 'done' ? 'finished' : 'needs you'}`,
      body: agent.message || '',
      silent: !this.cfg.sound,
      onClick: () => void this.jump(agent.id),
    });
  }

  private async jump(id: string): Promise<void> {
    const agent = this.registry.get(id);
    if (!agent) return;
    this.registry.markRead(id);
    const err = await focusAgentWindow(agent, this.cfg.editors, this.ctx.platform.launcher);
    if (err) {
      console.warn(`Jump to ${agent.title} failed: ${err}`);
      this.ctx.bus.emit('notice', { title: `Can't open ${agent.title}`, text: err, tone: 'attention' });
    }
  }

  private agentCommand(a: AgentInfo): Command {
    const urgent = a.unread && (a.status === 'waiting' || a.status === 'done');
    return {
      id: `agents.jump:${a.id}`,
      title: a.title,
      // The palette shows these commands first, in their own section (see the groups in main.ts).
      group: AGENT_WINDOWS_GROUP,
      detail: [a.message, a.project && path.basename(a.project) !== a.title ? a.project : '', ago(a.updatedAt)]
        .filter(Boolean).join(' · '),
      keywords: ['agent', 'jump', a.source, a.status],
      // After the user saw a finished agent, show it as idle. So seen and unseen results look different.
      badge: () => STATUS_BADGE[a.status === 'done' && !a.unread ? 'idle' : a.status],
      priority: urgent ? (a.status === 'waiting' ? 120 : 110) : a.status === 'ended' ? 5 : 20,
      run: () => this.jump(a.id),
      dismiss: () => this.registry.discard(a.id),
    };
  }

  private registerCommands(): void {
    const { commands, bus } = this.ctx;
    const s = this.ctx.subscriptions;
    s.add(commands.registerProvider(() => this.registry.list().map((a) => this.agentCommand(a))));
    const muted = () => Date.now() < this.mutedUntil;
    s.add(commands.register(
      {
        id: 'agents.list',
        title: 'Show agents',
        visible: () => false,
        run: () => { commands.run('palette.open', { query: 'agent ' }); },
      },
      {
        id: 'agents.markAllRead',
        title: 'Mark all agents as seen',
        keywords: ['clear', 'read', 'dismiss'],
        visible: () => this.registry.list().some((a) => a.unread),
        run: () => this.registry.markRead(),
      },
      {
        id: 'agents.forgetFinished',
        title: 'Forget finished agents',
        keywords: ['clear', 'clean'],
        visible: () => this.registry.list().some((a) => a.status === 'done' || a.status === 'idle' || a.status === 'ended'),
        run: () => this.registry.forgetIdle(),
      },
      {
        id: 'agents.mute',
        title: () => (muted() ? 'Unmute agent notices' : 'Mute agent notices for 1 hour'),
        keywords: ['notifications', 'quiet', 'silence', 'do not disturb', 'dnd', 'focus'],
        checked: muted,
        run: () => {
          this.mutedUntil = muted() ? 0 : Date.now() + MUTE_MS;
          bus.emit('commands:changed');
        },
      },
      {
        id: 'agents.test',
        title: 'Send a test notice',
        keywords: ['notification', 'try', 'demo'],
        run: () => this.registry.apply({
          v: 1, source: 'slavedriver', sessionId: `test-${Date.now()}`, type: 'question',
          title: 'Test agent', message: 'Should I rewrite everything in Rust?',
          project: this.ctx.paths.root, host: { app: 'vscode' },
        }),
      },
      {
        id: 'agents.installHooks',
        title: () => (hooksInstalled() ? 'Reinstall Claude Code hooks' : 'Connect Claude Code (install hooks)'),
        detail: () => `Adds SlaveDriver hooks to ${claudeSettingsFile()} (backup kept next to it)`,
        keywords: ['setup', 'integration', 'claude', 'connect'],
        run: () => {
          try {
            const file = installHooks(this.hookCommand);
            bus.emit('notice', { title: 'Claude Code connected', text: `Hooks added to ${file}. New and resumed sessions will report in.`, tone: 'done' });
          } catch (e) {
            bus.emit('notice', { title: 'Could not install hooks', text: (e as Error).message });
          }
          bus.emit('commands:changed');
        },
      },
      {
        id: 'agents.uninstallHooks',
        title: 'Disconnect Claude Code (remove hooks)',
        visible: () => hooksInstalled(),
        run: () => {
          try {
            uninstallHooks();
            bus.emit('notice', { title: 'Claude Code disconnected', text: 'SlaveDriver hooks removed.' });
          } catch (e) {
            bus.emit('notice', { title: 'Could not remove hooks', text: (e as Error).message });
          }
          bus.emit('commands:changed');
        },
      },
      {
        id: 'agents.openBusFile',
        title: 'Show agent bus details',
        detail: () => `Port ${this.server.port || '—'}; protocol in src/shared/agent-protocol.ts`,
        keywords: ['port', 'token', 'debug', 'integration'],
        run: () => this.ctx.platform.launcher.revealInFolder(discoveryFile()),
      },
    ));
  }
}
