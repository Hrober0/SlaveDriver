#!/usr/bin/env node
// Claude Code -> SlaveDriver adapter. Claude Code runs this as a hook (installed from the palette:
// "Connect Claude Code") with the hook payload on stdin. It maps the payload onto the SlaveDriver
// Agent Event Protocol (src/shared/agent-protocol.ts; keep the two in step) and POSTs it to the
// running app. It never blocks or fails the agent: any problem (app not running, timeout) is ignored.
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

// The app may look up this process's ancestry (about a second on Windows) before it answers, once
// per session. The hook runs async, so waiting does not slow Claude Code down.
const TIMEOUT_MS = 6000;
const busFile = process.env.SLAVEDRIVER_BUS_FILE || path.join(os.homedir(), '.slavedriver', 'agent-bus.json');

const done = () => process.exit(0);
setTimeout(done, TIMEOUT_MS * 2).unref();

/** Collapses whitespace, strips simple markdown and cuts to `max` chars. */
function excerpt(text, max) {
  if (typeof text !== 'string') return undefined;
  const t = text.replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>]+/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return undefined;
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** Which editor this session runs in, so the app knows which window to bring forward. */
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

/** Claude Code hook payload -> protocol event, or null to stay quiet. */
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

function post(bus, event) {
  const body = JSON.stringify(event);
  const req = http.request({
    host: '127.0.0.1',
    port: bus.port,
    path: '/v1/events',
    method: 'POST',
    timeout: TIMEOUT_MS,
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
      Authorization: `Bearer ${bus.token}`,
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
    // VS Code's main process; the app finds this session's own window (extension host) below it.
    const editorPid = Number(process.env.VSCODE_PID);
    if (event.host.app !== 'terminal' && Number.isInteger(editorPid) && editorPid > 0) event.host.pid = editorPid;
    event.pid = process.pid;
    event.ts = Date.now();
    let bus;
    try {
      bus = JSON.parse(fs.readFileSync(busFile, 'utf8'));
    } catch {
      return done();   // SlaveDriver is not running
    }
    post(bus, event);
  } catch {
    done();
  }
});
