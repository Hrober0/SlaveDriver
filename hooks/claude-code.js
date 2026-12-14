#!/usr/bin/env node
// The adapter for Claude Code. Claude Code runs this script as a hook, with the hook data on stdin.
// The palette command "Connect Claude Code" installs the hook. The adapter turns the hook data into
// an agent event (src/shared/agent-protocol.ts; keep the two files in agreement). It POSTs the agent
// event to the agent bus of the running app. It never blocks the agent and never makes it fail
// (RULES.md A1). It ignores all problems (app not running, timeout).
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

// Before it answers, the app can look up the parent processes of this process (about 1 s on Windows).
// It does this one time per session. The hook runs async, so the wait does not slow Claude Code.
const TIMEOUT_MS = 6000;
const agentBusFile = process.env.SLAVEDRIVER_AGENT_BUS_FILE || path.join(os.homedir(), '.slavedriver', 'agent-bus.json');

const done = () => process.exit(0);
setTimeout(done, TIMEOUT_MS * 2).unref();

/** Collapses whitespace, removes simple markdown and cuts the text to `max` characters. */
function excerpt(text, max) {
  if (typeof text !== 'string') return undefined;
  const t = text.replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>]+/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return undefined;
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** Gives the editor that this session runs in. Then the app knows which editor window to bring to the front. */
function hostApp() {
  const e = process.env;
  const hints = `${e.VSCODE_GIT_ASKPASS_NODE || ''} ${e.VSCODE_CWD || ''} ${e.TERM_PROGRAM_VERSION || ''}`.toLowerCase();
  const inVsCodeFamily = e.TERM_PROGRAM === 'vscode' || e.VSCODE_IPC_HOOK_CLI || e.VSCODE_PID
    || /vscode/i.test(e.CLAUDE_CODE_ENTRYPOINT || '');
  if (!inVsCodeFamily) return 'terminal';
  if (hints.includes('cursor')) return 'cursor';
  if (hints.includes('windsurf')) return 'windsurf';
  if (hints.includes('insiders')) return 'vscode-insiders';
  return 'vscode';
}

/** Turns Claude Code hook data into an agent event. Returns null when there is nothing to send. */
function toEvent(h) {
  const base = { v: 1, source: 'claude-code', sessionId: h.session_id };
  switch (h.hook_event_name) {
    case 'SessionStart':
      return { ...base, type: 'session-start', title: h.session_title || undefined };
    case 'UserPromptSubmit':
      return { ...base, type: 'working', message: excerpt(h.prompt, 140) };
    case 'PreToolUse': {
      const input = h.tool_input || {};
      if (h.tool_name === 'AskUserQuestion') {
        const q = Array.isArray(input.questions) && input.questions[0];
        return { ...base, type: 'question', message: excerpt((q && q.question) || input.question || 'Has a question for you', 300) };
      }
      if (h.tool_name === 'ExitPlanMode') return { ...base, type: 'question', message: 'Plan ready for your review' };
      return null;
    }
    case 'PostToolUse':
      // A tool ran. So the user answered the question or gave the permission in the editor, and the
      // agent works again. This clears "needs you" also when the user did not click the mascot or
      // the palette (RULES.md A3).
      return { ...base, type: 'working' };
    case 'Notification':
      if (h.notification_type === 'auth_success') return null;
      return { ...base, type: 'attention', reason: h.notification_type, message: excerpt(h.message, 300) };
    case 'Stop':
      return { ...base, type: 'done', message: excerpt(h.last_assistant_message, 300) };
    case 'SessionEnd':
      return { ...base, type: 'session-end' };
    default:
      return null;
  }
}

function post(agentBus, event) {
  const body = JSON.stringify(event);
  const req = http.request({
    host: '127.0.0.1',
    port: agentBus.port,
    path: '/v1/events',
    method: 'POST',
    timeout: TIMEOUT_MS,
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
      Authorization: `Bearer ${agentBus.token}`,
    },
  }, (res) => { res.resume(); res.on('end', done); });
  req.on('timeout', () => req.destroy());
  req.on('error', done);
  req.end(body);
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { input += c; });
process.stdin.on('end', () => {
  try {
    const hook = JSON.parse(input);
    const event = hook && hook.session_id && toEvent(hook);
    if (!event) return done();
    const project = process.env.CLAUDE_PROJECT_DIR || hook.cwd;
    event.project = project;
    event.host = { app: hostApp() };
    // The main process of VS Code. Below it, the app finds the window process (extension host) of this session.
    const editorPid = Number(process.env.VSCODE_PID);
    if (event.host.app !== 'terminal' && Number.isInteger(editorPid) && editorPid > 0) event.host.pid = editorPid;
    event.pid = process.pid;
    event.ts = Date.now();
    let agentBus;
    try {
      agentBus = JSON.parse(fs.readFileSync(agentBusFile, 'utf8'));
    } catch {
      return done();   // the app does not run
    }
    post(agentBus, event);
  } catch {
    done();
  }
});
