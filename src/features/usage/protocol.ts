// Token usage as the usage panel shows it. The panel is a PanelWindow with id 'usage'.

/** main -> window: fresher numbers while the panel is open (no re-open, no fade). */
export const USAGE_UPDATE = 'sd:usage:update';

export interface TokenCounts {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
  /** Requests (assistant messages) counted. */
  requests: number;
}

export interface UsageWindow {
  label: string;
  /** Rolling window start (ms since epoch). */
  since: number;
  totals: TokenCounts;
  /** Biggest first. */
  projects: Array<{ name: string; tokens: number }>;
  models: Array<{ name: string; tokens: number }>;
}

export interface UsageReport {
  windows: UsageWindow[];
  /** Files read, for the footer. */
  files: number;
  scannedAt: number;
  /** Still reading transcripts (first open can take a moment). */
  partial: boolean;
  source: string;
  /** Plan limits from the Claude account (see plan-limits.ts); undefined while loading. */
  limits?: PlanLimits;
}

export interface PlanLimit {
  /** e.g. 'five_hour', 'seven_day', 'seven_day_opus'. */
  key: string;
  label: string;
  /** 0..100. */
  percent: number;
  /** ms since epoch, if known. */
  resetsAt?: number;
}

export type PlanLimits =
  | { ok: true; limits: PlanLimit[]; fetchedAt: number }
  | { ok: false; reason: string };
