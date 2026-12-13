import path from 'path';
import type { AgentAlert, AgentEvent, AgentInfo } from '../../shared/agent-protocol';

export interface RegistryEvents {
  changed(list: AgentInfo[]): void;
  alert(a: AgentAlert): void;
}

/** What every agent is doing, built from the event stream. */
export class AgentRegistry {
  private agents = new Map<string, AgentInfo>();

  constructor(private readonly events: RegistryEvents, private readonly forgetAfterMs: () => number) {}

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
      // Kept (as 'ended') while its editor window is open, so you can still jump back to it.
      if (!prev) return;
      this.agents.set(key, { ...prev, status: 'ended', unread: false, updatedAt: now });
      this.changed();
      return;
    }
    // Claude Code re-notifies after a minute of idling; the "done" already told the user.
    if (e.type === 'attention' && e.reason === 'idle_prompt' && prev && prev.status !== 'working') return;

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

  /** Records which editor window process the agent runs in (see AgentInfo.windowPid). */
  setWindow(id: string, pid: number): void {
    const a = this.agents.get(id);
    if (a) a.windowPid = pid;
  }

  /** Removes one agent from the list. It comes back with its next event. */
  discard(id: string): void {
    if (this.agents.delete(id)) this.changed();
  }

  /** Drops agents that finished, ended or went quiet. */
  forgetIdle(): void {
    for (const [k, a] of this.agents) if (a.status !== 'working' && a.status !== 'waiting') this.agents.delete(k);
    this.changed();
  }

  /**
   * Drops agents whose editor window closed. Agents without a known window are dropped after
   * `forgetAfter` of silence instead. Returns whether anything changed.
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
