import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { AGENT_PROTOCOL_VERSION, parseAgentEvent, type AgentEvent, type AgentInfo } from '../../shared/agent-protocol';

const MAX_BODY = 64 * 1024;

/** Where agents' hooks look up the port and token. Same path on every OS, no app paths needed. */
/** Longest the sender is kept waiting for an event to be handled (its hook allows 6 s). */
const EVENT_WAIT_MS = 4000;

export const discoveryFile = (): string =>
  process.env.SLAVEDRIVER_BUS_FILE || path.join(os.homedir(), '.slavedriver', 'agent-bus.json');

export interface BusHandlers {
  /** May take a moment (process lookups); the sender waits for it, up to EVENT_WAIT_MS. */
  event(e: AgentEvent): void | Promise<void>;
  agents(): AgentInfo[];
}

/**
 * The local agent event bus: HTTP on 127.0.0.1 only, bearer token required for everything but
 * /v1/health. No CORS headers, so web pages in a browser can't read or (with the custom header)
 * even send to it.
 */
export class AgentBusServer {
  private server: http.Server | null = null;
  private readonly token = crypto.randomBytes(24).toString('hex');
  port = 0;

  constructor(private readonly handlers: BusHandlers) {}

  async start(preferredPort: number): Promise<void> {
    const server = http.createServer((req, res) => this.handle(req, res));
    server.on('clientError', (_e, socket) => socket.destroy());
    this.server = server;
    try {
      await listen(server, preferredPort);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE' || !preferredPort) throw e;
      console.warn(`Agent bus: port ${preferredPort} is busy, using a random one.`);
      await listen(server, 0);
    }
    this.port = (server.address() as { port: number }).port;
    this.writeDiscovery();
    console.log(`Agent bus listening on 127.0.0.1:${this.port}`);
  }

  stop(): void {
    this.server?.close();
    this.server = null;
    // Only remove the discovery file if it is still ours.
    try {
      const f = discoveryFile();
      if (JSON.parse(fs.readFileSync(f, 'utf8')).pid === process.pid) fs.unlinkSync(f);
    } catch { /* already gone */ }
  }

  private writeDiscovery(): void {
    const f = discoveryFile();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const body = { v: AGENT_PROTOCOL_VERSION, port: this.port, token: this.token, pid: process.pid };
    fs.writeFileSync(f, JSON.stringify(body, null, 2), { mode: 0o600 });
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    const reply = (code: number, body: unknown) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const url = req.url?.split('?')[0];
    if (req.method === 'GET' && url === '/v1/health') return reply(200, { name: 'slavedriver', v: AGENT_PROTOCOL_VERSION });
    if (!this.authorized(req)) return reply(401, { error: 'bad token' });
    if (req.method === 'GET' && url === '/v1/agents') return reply(200, { agents: this.handlers.agents() });
    if (req.method !== 'POST' || url !== '/v1/events') return reply(404, { error: 'not found' });

    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reply(413, { error: 'too large' });
        req.destroy();
      } else {
        chunks.push(c);
      }
    });
    req.on('end', async () => {
      if (size > MAX_BODY) return;
      let event: AgentEvent | null = null;
      try {
        event = parseAgentEvent(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch { /* fall through */ }
      if (!event) return reply(400, { error: 'invalid event' });
      try {
        await Promise.race([this.handlers.event(event), new Promise((r) => setTimeout(r, EVENT_WAIT_MS))]);
      } catch (e) {
        console.error('Agent event handler failed:', e);
      }
      reply(202, { ok: true });
    });
  }

  private authorized(req: http.IncomingMessage): boolean {
    const got = Buffer.from(String(req.headers.authorization || ''));
    const want = Buffer.from(`Bearer ${this.token}`);
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  }
}

function listen(server: http.Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (e: Error) => reject(e);
    server.once('error', onError);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', onError);
      resolve();
    });
  });
}
