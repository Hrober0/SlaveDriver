// Token usage as the usage panel shows it. The usage panel is a PanelWindow with id 'usage'.

/** main -> window: newer numbers while the panel is open (no new open, no fade). */
export const USAGE_UPDATE = 'sd:usage:update';

export interface TokenCounts {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
  /** Number of counted requests (assistant messages). */
  requests: number;
}

export interface UsageWindow {
  label: string;
  /** Start of the rolling time window (ms since the epoch). */
  since: number;
  totals: TokenCounts;
  /** Largest first. */
  projects: Array<{ name: string; tokens: number }>;
  models: Array<{ name: string; tokens: number }>;
}

export interface UsageReport {
  windows: UsageWindow[];
  /** Number of files read. The footer shows it. */
  files: number;
  scannedAt: number;
  /** True while the scanner reads transcripts. The first open can take some time. */
  partial: boolean;
  source: string;
  /** Plan limits from the Claude account (see plan-limits.ts). Undefined while they load. */
  limits?: PlanLimits;
}

export interface PlanLimit {
  /** For example 'five_hour', 'seven_day', 'seven_day_opus'. */
  key: string;
  label: string;
  /** 0..100. */
  percent: number;
  /** Time in ms since the epoch, if known. */
  resetsAt?: number;
}

export type PlanLimits =
  | { ok: true; limits: PlanLimit[]; fetchedAt: number }
  | { ok: false; reason: string };
