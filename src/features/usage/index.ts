import type { Feature, FeatureContext } from '../../core/feature';
import { PanelWindow } from '../../core/panel-window';
import { USAGE_UPDATE, type UsageReport } from './protocol';
import { PlanLimitsReader } from './plan-limits';
import { UsageScanner } from './scanner';

export interface UsageConfig {
  /** Get the plan limits from the Claude account. This reads the Claude Code login (see plan-limits.ts). */
  planLimits: boolean;
}

/**
 * Claude usage. It shows the plan limits in %, as /usage of Claude Code shows them. The plan limits
 * come from the Claude account (plan-limits.ts tells why this reads the Claude Code login). It also
 * shows the token usage on this computer from the local transcripts: last 5 hours, today, last
 * 7 days, by project and by model.
 */
export const usageFeature: Feature = {
  id: 'usage',
  title: 'Token usage',
  description: 'Plan limits (as in /usage) and Claude tokens used on this computer (5 h, today, 7 days).',
  enabledByDefault: true,
  configDefaults: { planLimits: true } satisfies UsageConfig,
  activate(ctx) {
    activateUsage(ctx);
  },
};

function activateUsage(ctx: FeatureContext): void {
  const scanner = new UsageScanner();
  const planLimits = new PlanLimitsReader();
  const cfg = () => ctx.config.section<UsageConfig>('usage');
  const panel = new PanelWindow<UsageReport>({
    id: 'usage',
    width: 520,
    maxHeight: 720,
    placer: ctx.platform.windows,
    locateCursor: ctx.locateCursor,
  });
  ctx.subscriptions.add(panel);
  ctx.subscriptions.add(ctx.commands.register({
    id: 'usage.show',
    title: 'Show token usage',
    detail: 'Plan limits, and Claude tokens used on this computer: last 5 hours, today, last 7 days',
    keywords: ['usage', 'tokens', 'limits', 'cost', 'stats', 'claude'],
    priority: 60,
    run: async () => {
      // Open immediately with the known data. Update the panel when the scan and the plan limits arrive.
      const wantLimits = cfg().planLimits;
      let report: UsageReport = { ...scanner.snapshot(), limits: wantLimits ? undefined : { ok: false, reason: 'off' } };
      panel.open(report, null);
      const push = (r: Partial<UsageReport>) => {
        report = { ...report, ...r };
        panel.update(USAGE_UPDATE, report);
      };
      await Promise.all([
        scanner.report().then((r) => push({ ...r, limits: report.limits })),
        wantLimits ? planLimits.get().then((limits) => push({ limits })) : null,
      ]);
    },
  }));
}
