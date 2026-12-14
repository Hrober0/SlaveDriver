import path from 'path';
import type { AgentAlert, AgentEvent, AgentInfo } from '../../shared/agent-protocol';

export interface RegistryEvents {
  changed(list: AgentInfo[]): void;
  alert(a: AgentAlert): void;
}

/** The state of every agent, built from the stream of agent events. */
export class AgentRegistry {
  private agents = new Map<string, AgentInfo>();

  constructor(private readonly events: RegistryEvents, private readonly forgetAfterMs: () => number) {}

  /** Puts back agents saved before a restart of the app. Agents that are known already stay as they are. */
  restore(list: AgentInfo[]): void {
    for (const a of list) {
      if (!a || typeof a.id !== 'string' || this.agents.has(a.id)) continue;
      // The "done" of an agent can come while the app does not run. A restored agent is not shown as
      // working, so the mascot does not wait for it forever. Its next agent event sets the real status.
      this.agents.set(a.id, a.status === 'working' ? { ...a, status: 'idle' } : a);
    }
    if (list.length) this.changed();
  }

  list(): AgentInfo[] {
    return [...this.agents.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  get(id: string): AgentInfo | undefined {
    return this.agents.get(id);
  }

  apply(e: AgentEvent, now = Date.now()): void {
    const key = `${e.source}:${e.sessionId}`;
    const prev = this.agents.get(key);
    if (e.type === 'session-end') {
      // The agent stays (as 'ended') while its editor window is open. So the user can still jump back to it.
      if (!prev) return;
      this.agents.set(key, { ...prev, status: 'ended', unread: false, updatedAt: now });
      this.changed();
      return;
    }
    // Claude Code sends a notification again after one minute idle. The "done" already informed the user.
    if (e.type === 'attention' && e.reason === 'idle_prompt' && prev && prev.status !== 'working') return;
    // The adapter sends 'working' without a text after each tool (Claude Code: PostToolUse). While the
    // agent works already, that changes nothing. So the app does not save the list at each tool.
    if (e.type === 'working' && !e.message && prev?.status === 'working') {
      prev.updatedAt = now;
      return;
    }

    const project = e.project ?? prev?.project;
    const a: AgentInfo = {
      id: key,
      source: e.source,
      title: e.title || prev?.title || (project ? path.basename(project) : e.source),
      project,
      host: e.host ?? prev?.host,
      status: prev?.status ?? 'idle',
      message: prev?.message,
      updatedAt: now,
      unread: prev?.unread ?? false,
      windowPid: prev?.windowPid,
    };
    let alert: AgentAlert['kind'] | null = null;
    switch (e.type) {
      case 'session-start':
        a.status = 'idle';
        break;
      case 'working':
        // 'working' clears "needs you", also when the user answered in the editor (RULES.md A3).
        a.status = 'working';
        a.unread = false;
        a.message = e.message;
        break;
      case 'question':
      case 'attention':
        a.status = 'waiting';
        a.unread = true;
        a.message = e.message;
        alert = e.type;
        break;
      case 'done':
        a.status = 'done';
        a.unread = true;
        a.message = e.message;
        alert = 'done';
        break;
    }
    this.agents.set(key, a);
    this.changed();
    if (alert) this.events.alert({ agent: a, kind: alert });
  }

  markRead(id?: string): void {
    let any = false;
    for (const a of this.agents.values()) {
      if ((id === undefined || a.id === id) && a.unread) {
        a.unread = false;
        any = true;
      }
    }
    if (any) this.changed();
  }

  /** Records the window process that the agent runs in (see AgentInfo.windowPid). */
  setWindow(id: string, pid: number): void {
    const a = this.agents.get(id);
    if (a) a.windowPid = pid;
  }

  /** Removes one agent from the list. The agent comes back with its next agent event. */
  discard(id: string): void {
    if (this.agents.delete(id)) this.changed();
  }

  /** Removes agents that finished, ended or became idle. */
  forgetIdle(): void {
    for (const [k, a] of this.agents) if (a.status !== 'working' && a.status !== 'waiting') this.agents.delete(k);
    this.changed();
  }

  /**
   * Removes agents whose editor window closed. An agent without a known editor window is removed
   * after `forgetAfter` without agent events instead. Returns true if something changed.
   */
  sweep(alive: (pid: number) => boolean, now = Date.now()): boolean {
    const cutoff = now - this.forgetAfterMs();
    let any = false;
    for (const [k, a] of this.agents) {
      const gone = a.windowPid ? !alive(a.windowPid) : a.updatedAt < cutoff;
      if (gone) {
        this.agents.delete(k);
        any = true;
      }
    }
    if (any) this.changed();
    return any;
  }

  private changed(): void {
    this.events.changed(this.list());
  }
}
