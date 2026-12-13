import fs from 'fs';
import os from 'os';
import path from 'path';
import type { PlanLimit, PlanLimits } from './protocol';

/*
 * WHY THIS READS YOUR CLAUDE LOGIN
 *
 * Token usage comes from the local transcripts (scanner.ts). The plan limits are different. Claude
 * Code shows them in /usage ("5-hour limit: 42% used, resets 23:00"). They are not stored on this
 * computer. Only the Anthropic servers know them. The only way to get them is to ask the server as
 * the user. The request uses the OAuth access token that Claude Code saved at login
 * (~/.claude/.credentials.json). The user explicitly allowed this. To switch it off, set
 * config.json `usage.planLimits: false`.
 *
 * What this code does and does not do with the token:
 *  - It reads the token from disk only when the usage panel opens (at most once a minute, see CACHE_MS).
 *  - It sends the token only to api.anthropic.com, over HTTPS, in the Authorization header.
 *  - It never logs, stores or shows the token, and never gives it to a window.
 *  - It never refreshes the token. Claude Code owns the login. A refresh here would rotate the
 *    refresh token and log Claude Code out. If the token has expired, the panel says so. Claude
 *    Code renews the token on its next request.
 *
 * Caveat: /api/oauth/usage is not a documented public API. Claude Code itself calls it. Its shape
 * can change, so the parsing below is defensive. A failure only hides the plan limits section.
 * On macOS, Claude Code keeps the login in the Keychain, not in this file. There, the section
 * only says that the app did not find the login.
 */

const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage';
const OAUTH_BETA = 'oauth-2025-04-20';
const CACHE_MS = 60_000;
const TIMEOUT_MS = 8000;

const LABELS: Record<string, string> = {
  five_hour: '5-hour limit',
  seven_day: 'Weekly limit (all models)',
  seven_day_opus: 'Weekly limit (Opus)',
  seven_day_sonnet: 'Weekly limit (Sonnet)',
  seven_day_oauth_apps: 'Weekly limit (apps)',
};

const credentialsFile = (): string =>
  path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), '.credentials.json');

/** Reads only the access token and its expiry time from the file. It keeps nothing else. */
async function readAccessToken(): Promise<{ token: string; expiresAt?: number } | string> {
  let raw: string;
  try {
    raw = await fs.promises.readFile(credentialsFile(), 'utf8');
  } catch {
    return 'Claude Code login not found on this computer';
  }
  try {
    const o = JSON.parse(raw)?.claudeAiOauth;
    if (typeof o?.accessToken !== 'string' || !o.accessToken) return 'Claude Code is not logged in with a Claude account';
    return { token: o.accessToken, expiresAt: typeof o.expiresAt === 'number' ? o.expiresAt : undefined };
  } catch {
    return 'Could not read the Claude Code login';
  }
}

const humanize = (k: string): string => LABELS[k] ?? k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Returns every `{ utilization: number, resets_at?: string }` entry of the answer, with any key. */
function parse(body: unknown): PlanLimit[] {
  if (!body || typeof body !== 'object') return [];
  const out: PlanLimit[] = [];
  for (const [key, v] of Object.entries(body as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const u = (v as Record<string, unknown>).utilization;
    if (typeof u !== 'number' || !Number.isFinite(u)) continue;
    const r = (v as Record<string, unknown>).resets_at;
    const resetsAt = typeof r === 'string' ? Date.parse(r) : NaN;
    out.push({
      key,
      label: humanize(key),
      percent: Math.max(0, Math.min(100, u)),
      resetsAt: Number.isFinite(resetsAt) ? resetsAt : undefined,
    });
  }
  const order = Object.keys(LABELS);
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  return out.sort((a, b) => rank(a.key) - rank(b.key));
}

export class PlanLimitsReader {
  private cached: PlanLimits | null = null;
  private at = 0;
  private inflight: Promise<PlanLimits> | null = null;

  async get(now = Date.now()): Promise<PlanLimits> {
    if (this.cached && now - this.at < CACHE_MS) return this.cached;
    if (!this.inflight) {
      this.inflight = this.fetch().then((r) => {
        this.cached = r;
        this.at = Date.now();
        return r;
      }).finally(() => { this.inflight = null; });
    }
    return this.inflight;
  }

  private async fetch(): Promise<PlanLimits> {
    const cred = await readAccessToken();
    if (typeof cred === 'string') return { ok: false, reason: cred };
    if (cred.expiresAt && cred.expiresAt < Date.now()) {
      return { ok: false, reason: 'Claude Code login expired; it renews on its next request' };
    }
    try {
      const res = await fetch(USAGE_URL, {
        headers: { Authorization: `Bearer ${cred.token}`, 'anthropic-beta': OAUTH_BETA, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 401 || res.status === 403) return { ok: false, reason: 'Claude account refused the request (log in again in Claude Code)' };
      if (!res.ok) return { ok: false, reason: `Claude account answered HTTP ${res.status}` };
      const limits = parse(await res.json());
      if (!limits.length) return { ok: false, reason: 'No plan limits in the answer (API changed or not a subscription plan)' };
      return { ok: true, limits, fetchedAt: Date.now() };
    } catch (e) {
      return { ok: false, reason: `Could not reach Claude: ${(e as Error).name === 'TimeoutError' ? 'timed out' : (e as Error).message}` };
    }
  }
}
