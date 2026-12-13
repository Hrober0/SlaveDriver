import path from 'path';
import type { AgentAlert, AgentEvent, AgentInfo, AgentStatus } from '../../shared/agent-protocol';
import type { Command } from '../../core/commands';
import type { Feature, FeatureContext } from '../../core/feature';
import { AgentBusServer, discoveryFile } from './bus-server';
import { focusAgentWindow } from './focus';
import { claudeSettingsFile, hooksInstalled, installHooks, uninstallHooks } from './hooks-installer';
import { AgentRegistry } from './registry';

export interface AgentsConfig {
  /** Preferred local port of the agent bus (a random one is used if it is taken). */
  port: number;
  notifyWhenDone: boolean;
  notifyOnQuestion: boolean;
  /** Sound for system notifications (toasts have their own `toasts.sound`). */
  sound: boolean;
  /** System notifications: 'auto' = only when the toasts feature is off. */
  systemNotifications: 'auto' | 'always' | 'never';
  /** Host app -> CLI that focuses its window when given the project folder. */
  editors: Record<string, string>;
  forgetAfterHours: number;
}

const MUTE_MS = 60 * 60 * 1000;
/** Palette section with one "open this agent's window" entry per agent. */
export const AGENT_WINDOWS_GROUP = 'agents.windows';

const STATUS_BADGE: Record<AgentStatus, { label: string; color: string }> = {
  waiting: { label: 'needs you', color: 'yellow' },
  done: { label: 'done', color: 'green' },
  working: { label: 'working', color: 'blue' },
  idle: { label: 'idle', color: 'gray' },
  ended: { label: 'ended', color: 'gray' },
};

/** How often closed editor windows are looked for (their agents leave the list). */
const SWEEP_MS = 15_000;

/**
 * Knows what the agents in every editor window are doing. Agents report over a local HTTP bus
 * (see src/shared/agent-protocol.ts); for Claude Code, a hook script does it (hooks/claude-code.js).
 */
export const agentsFeature: Feature = {
  id: 'agents',
  title: 'Agent notifications',
  description: 'Tells you when agents in any VS Code window finish or need an answer; jump to them.',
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
      ctx.bus.emit('notify', { title: 'Agent notifications are off', text: `Could not open the local agent bus: ${(e as Error).message}` });
    });
    s.add(() => this.server.stop());
    s.add(() => ctx.bus.emit('agents:changed', []));
    // Re-evaluate "x min ago" now and then; drop agents whose editor window closed.
    const t = setInterval(() => ctx.bus.emit('agents:changed', this.registry.list()), 60_000);
    const sweep = setInterval(() => this.registry.sweep((pid) => ctx.platform.processes.alive(pid)), SWEEP_MS);
    s.add(() => { clearInterval(t); clearInterval(sweep); });
    this.registerCommands();
  }

  private get cfg(): AgentsConfig {
    return this.ctx.config.section<AgentsConfig>('agents');
  }

  /** Sessions whose window lookup was already tried (it lists every process: once is enough). */
  private readonly windowLookups = new Set<string>();

  private async onEvent(e: AgentEvent): Promise<void> {
    this.registry.apply(e);
    const id = `${e.source}:${e.sessionId}`;
    // Find the session's own editor window process while the sender is still alive (it waits for
    // our reply): the child of the editor's main process on the sender's ancestry. In VS Code that
    // is the window's extension host, which lives exactly as long as the window.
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
      this.ctx.bus.emit('notify', { title: `Can't open ${agent.title}`, text: err, tone: 'attention' });
    }
  }

  private agentCommand(a: AgentInfo): Command {
    const urgent = a.unread && (a.status === 'waiting' || a.status === 'done');
    return {
      id: `agents.jump:${a.id}`,
      title: a.title,
      // Listed first in the palette, in their own section (see main.ts groups).
      group: AGENT_WINDOWS_GROUP,
      detail: [a.message, a.project && path.basename(a.project) !== a.title ? a.project : '', ago(a.updatedAt)]
        .filter(Boolean).join(' · '),
      keywords: ['agent', 'jump', a.source, a.status],
      badge: () => STATUS_BADGE[a.status],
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
        title: () => (muted() ? 'Unmute agent notifications' : 'Mute agent notifications for 1 hour'),
        keywords: ['quiet', 'silence', 'do not disturb', 'dnd', 'focus'],
        checked: muted,
        run: () => {
          this.mutedUntil = muted() ? 0 : Date.now() + MUTE_MS;
          bus.emit('commands:changed');
        },
      },
      {
        id: 'agents.test',
        title: 'Send a test notification',
        keywords: ['try', 'demo'],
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
            const file = installHooks(path.join(this.ctx.paths.root, 'hooks', 'claude-code.js'));
            bus.emit('notify', { title: 'Claude Code connected', text: `Hooks added to ${file}. New and resumed sessions will report in.`, tone: 'done' });
          } catch (e) {
            bus.emit('notify', { title: 'Could not install hooks', text: (e as Error).message });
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
            bus.emit('notify', { title: 'Claude Code disconnected', text: 'SlaveDriver hooks removed.' });
          } catch (e) {
            bus.emit('notify', { title: 'Could not remove hooks', text: (e as Error).message });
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
