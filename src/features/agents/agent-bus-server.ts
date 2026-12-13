import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { AGENT_PROTOCOL_VERSION, parseAgentEvent, type AgentEvent, type AgentInfo } from '../../shared/agent-protocol';

const MAX_BODY = 64 * 1024;

/** Maximum time that the sender waits while the app handles an agent event. The hook of the sender allows 6 s. */
const EVENT_WAIT_MS = 4000;

/** The file where the hooks of agents look up the port and the token. The path is the same on every OS. It needs no app paths. */
export const discoveryFile = (): string =>
  process.env.SLAVEDRIVER_AGENT_BUS_FILE || path.join(os.homedir(), '.slavedriver', 'agent-bus.json');

export interface AgentBusHandlers {
  /** Can take some time (process lookups). The sender waits for it, up to EVENT_WAIT_MS. */
  event(e: AgentEvent): void | Promise<void>;
  agents(): AgentInfo[];
}

/**
 * The agent bus. It uses HTTP on 127.0.0.1 only. Every request except /v1/health needs the bearer
 * token. The agent bus sends no CORS headers, so web pages in a browser cannot read from it. Because
 * of the custom header, web pages also cannot send to it.
 */
export class AgentBusServer {
  private server: http.Server | null = null;
  private readonly token = crypto.randomBytes(24).toString('hex');
  port = 0;

  constructor(private readonly handlers: AgentBusHandlers) {}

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
    // Remove the discovery file only if this app process still owns it.
    try {
      const f = discoveryFile();
      if (JSON.parse(fs.readFileSync(f, 'utf8')).pid === process.pid) fs.unlinkSync(f);
    } catch { /* file does not exist */ }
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
      } catch { /* continue with event = null */ }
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
