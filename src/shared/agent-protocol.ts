/**
 * SlaveDriver Agent Event Protocol, v1.
 *
 * Any coding agent can report its work. It sends one agent event as JSON with POST to
 *   http://127.0.0.1:<port>/v1/events      with header  Authorization: Bearer <token>
 * The port and the token are in the discovery file `~/.slavedriver/agent-bus.json`. The app writes
 * this file again at every start. The file does not exist while the app is not running.
 * `GET /v1/health` answers without a token.
 *
 * The app understands only this neutral protocol. Each agent tool gets a small adapter. The adapter
 * turns the hook data of its tool into agent events (see hooks/claude-code.js). So support for
 * another agent tool never changes the app. Keep hooks/claude-code.js the same as this file. The
 * adapter is plain JS, so it runs without a build.
 */
export const AGENT_PROTOCOL_VERSION = 1;

export type AgentEventType =
  /** A session started. */
  | 'session-start'
  /**
   * The agent got a prompt and works on it, or works again after the user answered a question or a
   * permission prompt. The second form has no `message`.
   */
  | 'working'
  /** The agent cannot continue without the user: a permission prompt, or the agent is idle and waits for input. */
  | 'attention'
  /** The agent asked the user a question, or wants the user to approve a plan. */
  | 'question'
  /** The agent finished its turn. */
  | 'done'
  /** The session ended. */
  | 'session-end';

export interface AgentHost {
  /**
   * The program that the agent runs in: 'vscode', 'cursor', 'windsurf', 'terminal', and others.
   * The app maps this value to the editor command that brings the editor window to the front
   * (config.json `agents.editors`). A sender never sends a command line.
   */
  app?: string;
  /**
   * The id of the main process of the editor (VS Code: VSCODE_PID). With `AgentEvent.pid`, the app
   * can find the window process of the agent. The app keeps the agent in the list while that
   * editor window is open.
   */
  pid?: number;
}

export interface AgentEvent {
  v: 1;
  /** The agent tool that sent the agent event: 'claude-code', 'codex', and others. */
  source: string;
  /** Stays the same for one conversation. Agent events with the same id update one agent entry. */
  sessionId: string;
  type: AgentEventType;
  /** Project root directory. */
  project?: string;
  /** Display name. The default is the name of the project folder. */
  title?: string;
  /** Short text for the user: the question, the requested permission, or the last answer. */
  message?: string;
  /** More exact cause, for example the Claude Code notification type: 'permission_prompt', 'idle_prompt'. */
  reason?: string;
  host?: AgentHost;
  /** Time in ms since the epoch, from the clock of the sender. */
  ts?: number;
  /**
   * Process id of the sender (for example, the hook script). The sender must keep running while it
   * waits for the HTTP reply. The app can look up the parent processes of the sender before it answers.
   */
  pid?: number;
}

/** 'ended': the session ended. The agent stays in the list while its editor window is open, or until the user removes it. */
export type AgentStatus = 'idle' | 'working' | 'waiting' | 'done' | 'ended';

/** One agent as the app tracks it. */
export interface AgentInfo {
  id: string;
  source: string;
  title: string;
  project?: string;
  status: AgentStatus;
  /** The reason why the agent waits, or the last text of the agent. */
  message?: string;
  host?: AgentHost;
  updatedAt: number;
  /** True if something happened that the user did not look at yet. */
  unread: boolean;
  /** The window process of the editor window (VS Code: its extension host), if known. The agent stays in the list while this process runs. */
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

/** Validates untrusted input. Returns null if the input is not a usable agent event. */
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
