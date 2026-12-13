import { screen } from 'electron';
import type { Rect } from '../../shared/geometry';
import { IPC } from '../../shared/ipc';
import type { Mode, RendererState } from '../../shared/types';
import type { Feature, FeatureContext } from '../../core/feature';
import { onIpc } from '../../core/ipc';
import { OverlayManager } from './overlay-manager';
import { TargetSelector } from './target-selector';

// The agent area picker ignores drags smaller than this. Such drags are usually accidental clicks.
const MIN_TARGET_PX = 20;

/** Renderer state without the per-window fields (`origin`, `active`). */
export type BaseState = Omit<RendererState, 'origin' | 'active'>;

/**
 * The whip feature. The overlays draw a physics whip on the cursor. The feature also contains the
 * agent area picker: the user drags a box around the agent area. The picker uses the overlay page.
 * Modes: 'off' | 'whip' | 'target' ('target' is the agent area picker).
 */
export const whipFeature: Feature = {
  id: 'whip',
  title: 'Whip',
  description: 'Physics whip on the cursor; crack the mascot to motivate your agent.',
  enabledByDefault: true,
  activate(ctx) {
    new WhipController(ctx);
  },
};

class WhipController {
  private mode: Mode = 'off';
  private modeBeforeTarget: Mode = 'off';
  private showTarget = process.argv.includes('--show-target');
  private readonly overlays: OverlayManager;
  private readonly selector: TargetSelector;

  constructor(private readonly ctx: FeatureContext) {
    const requestState = () => this.sendState();
    this.overlays = new OverlayManager(ctx.locateCursor, ctx.platform.windows, requestState);
    this.selector = new TargetSelector(ctx.locateCursor, ctx.platform.windows, { requestState, cancelled: () => this.cancelTarget() });
    this.overlays.create();
    const s = ctx.subscriptions;
    s.add(() => { this.selector.close(); this.overlays.destroy(); });

    const displaysChanged = () => this.onDisplaysChanged();
    for (const ev of ['display-added', 'display-removed', 'display-metrics-changed'] as const) {
      screen.on(ev as 'display-added', displaysChanged);
      s.add(() => screen.removeListener(ev as 'display-added', displaysChanged));
    }

    for (const ev of ['config:changed', 'features:changed', 'area:changed'] as const) s.add(ctx.bus.on(ev, requestState));
    s.add(ctx.bus.on('mascot:changed', (m) => this.overlays.broadcast(IPC.mascot, m)));
    this.bindIpc();
    this.registerCommands();
  }

  private registerCommands(): void {
    const { commands, area, bus } = this.ctx;
    this.ctx.subscriptions.add(commands.register(
      {
        id: 'whip.toggle',
        title: () => (this.mode === 'whip' ? 'Holster whip' : 'Draw whip'),
        keywords: ['wipe', 'crack', 'motivate'],
        checked: () => this.mode === 'whip',
        priority: 50,
        run: () => this.setMode(this.mode === 'whip' ? 'off' : 'whip'),
      },
      {
        id: 'area.select',
        title: 'Set agent area…',
        detail: 'Drag a box around the agent panel (Esc cancels)',
        keywords: ['target'],
        run: () => this.selectTarget(),
      },
      {
        id: 'area.reset',
        title: 'Reset agent area to default',
        visible: () => !area.isDefault,
        run: () => area.set(null),
      },
      {
        id: 'area.toggleOutline',
        title: 'Show agent area outline',
        checked: () => this.showTarget,
        run: () => {
          this.showTarget = !this.showTarget;
          this.sendState();
          bus.emit('commands:changed');
        },
      },
    ));
  }

  private selectTarget(): void {
    if (this.mode === 'target') return;
    this.modeBeforeTarget = this.mode;
    this.setMode('target');
  }

  private setMode(next: Mode): void {
    const wasWhip = this.mode === 'whip';
    this.mode = next;
    if (next !== 'target') this.selector.close();
    if (next === 'whip') {
      this.overlays.show();
    } else {
      this.overlays.hide();
      if (next === 'target') this.selector.open();
    }
    // The selector windows request the state themselves after they load.
    if (next !== 'target') this.sendState();
    if (wasWhip !== (next === 'whip')) this.ctx.bus.emit('whip:changed', next === 'whip');
    this.ctx.bus.emit('commands:changed');
  }

  private leaveTarget(): void {
    this.setMode(this.modeBeforeTarget === 'whip' ? 'whip' : 'off');
  }

  private cancelTarget(): void {
    if (this.mode === 'target') this.leaveTarget();
  }

  private sendState(): void {
    const { area, words, config, mascot, isActive } = this.ctx;
    const base: BaseState = {
      mode: this.mode,
      target: area.rect,
      showTarget: this.showTarget,
      words: words.words,
      config: config.config,
      mascot: mascot.state,
      mascotWindow: isActive('mascot'),
    };
    this.overlays.sendState(base);
    this.selector.sendState(base);
  }

  /** Rebuilds the overlays after displays are added, removed or moved. */
  private onDisplaysChanged(): void {
    if (!this.overlays.layoutChanged()) return;
    this.overlays.create();
    this.ctx.mascot.respawn();
    if (this.mode === 'whip') this.setMode('whip');
  }

  private bindIpc(): void {
    const s = this.ctx.subscriptions;
    s.add(onIpc<Rect>(IPC.setTarget, (e, r) => {
      if (this.mode !== 'target' || r.width <= MIN_TARGET_PX || r.height <= MIN_TARGET_PX) return;
      const g = this.selector.toGlobal(e.sender, r);
      if (!g) return;
      this.leaveTarget();
      this.ctx.area.set(g);
      // The agent area is new. Send the mascot to it.
      this.ctx.mascot.respawn();
    }));
    s.add(onIpc<Rect | null>(IPC.dragUpdate, (e, r) => {
      if (this.mode === 'target') this.selector.mirrorDrag(e.sender, r);
    }));
    s.add(onIpc(IPC.cancelTarget, () => this.cancelTarget()));
    // The active overlay found a hit on the mascot. Start the hurt and hop animation of the mascot.
    // All windows show the animation.
    s.add(onIpc(IPC.mascotHit, () => { this.ctx.mascot.hit(); }));
  }
}
