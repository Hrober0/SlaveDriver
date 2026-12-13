/**
 * SlaveDriver Agent Event Protocol, v1.
 *
 * Any coding agent can report what it is doing by POSTing one of these as JSON to
 *   http://127.0.0.1:<port>/v1/events      with header  Authorization: Bearer <token>
 * Port and token are in the discovery file `~/.slavedriver/agent-bus.json` (rewritten at every
 * start; missing while SlaveDriver is not running). `GET /v1/health` answers without a token.
 *
 * SlaveDriver only speaks this neutral protocol. Each agent tool gets a small adapter that maps its
 * own hook payloads onto it (see hooks/claude-code.js), so supporting another agent never touches
 * the app. Keep hooks/claude-code.js in step with this file: it is plain JS so it runs without a build.
 */
export const AGENT_PROTOCOL_VERSION = 1;

export type AgentEventType =
  /** A session opened. */
  | 'session-start'
  /** The agent got a prompt and is busy. */
  | 'working'
  /** The agent is blocked on the user: a permission prompt, or idle waiting for input. */
  | 'attention'
  /** The agent asked the user a question (or wants a plan approved). */
  | 'question'
  /** The agent finished its turn. */
  | 'done'
  /** The session closed. */
  | 'session-end';

export interface AgentHost {
  /**
   * Where the agent runs: 'vscode', 'cursor', 'windsurf', 'terminal', ... The app maps this to the
   * editor command that brings the window to the front (config.json `agents.editors`); senders
   * never pass a command line.
   */
  app?: string;
  /**
   * The editor's main process id (VS Code: VSCODE_PID). With `AgentEvent.pid` it lets the app find
   * the agent's own editor window process and keep the agent listed while that window is open.
   */
  pid?: number;
}

export interface AgentEvent {
  v: 1;
  /** Which agent tool sent it: 'claude-code', 'codex', ... */
  source: string;
  /** Stable per conversation; events with the same id update one agent entry. */
  sessionId: string;
  type: AgentEventType;
  /** Project root directory. */
  project?: string;
  /** Display name; defaults to the project folder name. */
  title?: string;
  /** Short human text: the question, the permission asked for, the last answer. */
  message?: string;
  /** Finer cause, e.g. Claude Code's notification type: 'permission_prompt', 'idle_prompt'. */
  reason?: string;
  host?: AgentHost;
  /** ms since epoch, sender's clock. */
  ts?: number;
  /**
   * Process id of the sender (e.g. the hook script). It must still be running while it waits for the
   * HTTP reply: the app may look up its process ancestry before answering.
   */
  pid?: number;
}

/** 'ended': the session closed; still listed while its editor window is open, or until discarded. */
export type AgentStatus = 'idle' | 'working' | 'waiting' | 'done' | 'ended';

/** One agent as the app tracks it. */
export interface AgentInfo {
  id: string;
  source: string;
  title: string;
  project?: string;
  status: AgentStatus;
  /** Why it is waiting / what it said last. */
  message?: string;
  host?: AgentHost;
  updatedAt: number;
  /** Something happened the user has not looked at yet. */
  unread: boolean;
  /** The editor window's process (VS Code: its extension host), when known. Listed while it runs. */
  windowPid?: number;
}

export interface AgentAlert {
  agent: AgentInfo;
  kind: 'done' | 'question' | 'attention';
}

const TYPES: readonly AgentEventType[] = ['session-start', 'working', 'attention', 'question', 'done', 'session-end'];

const pid = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : undefined;

const str = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.length ? v.slice(0, max) : undefined;

/** Validates untrusted input. Returns null if it is not a usable event. */
export function parseAgentEvent(raw: unknown): AgentEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const sessionId = str(r.sessionId, 200);
  const type = r.type as AgentEventType;
  if (!sessionId || !TYPES.includes(type)) return null;
  const h = r.host && typeof r.host === 'object' ? (r.host as Record<string, unknown>) : null;
  return {
    v: 1,
    source: str(r.source, 40) || 'unknown',
    sessionId,
    type,
    project: str(r.project, 1000),
    title: str(r.title, 120),
    message: str(r.message, 600),
    reason: str(r.reason, 60),
    host: h ? { app: str(h.app, 40), pid: pid(h.pid) } : undefined,
    ts: typeof r.ts === 'number' ? r.ts : undefined,
    pid: pid(r.pid),
  };
}
