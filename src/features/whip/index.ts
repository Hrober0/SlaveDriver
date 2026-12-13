import { screen } from 'electron';
import type { Rect } from '../../shared/geometry';
import { IPC } from '../../shared/ipc';
import type { Mode, RendererState } from '../../shared/types';
import type { Feature, FeatureContext } from '../../core/feature';
import { onIpc } from '../../core/ipc';
import { OverlayManager } from './overlay-manager';
import { AgentAreaSelector } from './agent-area-selector';

// The agent area picker ignores drags smaller than this. Such drags are usually accidental clicks.
const MIN_AREA_PX = 20;

/** Renderer state without the per-window fields (`origin`, `active`). */
export type BaseState = Omit<RendererState, 'origin' | 'active'>;

/**
 * The whip feature. The overlays draw a physics whip on the cursor. The feature also contains the
 * agent area picker: the user drags a box around the agent area. The picker uses the overlay page.
 * Modes: 'off' | 'whip' | 'agentArea' ('agentArea' is the agent area picker).
 */
export const whipFeature: Feature = {
  id: 'whip',
  title: 'Whip',
  description: 'Physics whip on the cursor; hit the mascot to motivate your agent.',
  enabledByDefault: true,
  activate(ctx) {
    new WhipController(ctx);
  },
};

class WhipController {
  private mode: Mode = 'off';
  private modeBeforeAgentArea: Mode = 'off';
  private showAgentArea = process.argv.includes('--show-agent-area');
  private readonly overlays: OverlayManager;
  private readonly selector: AgentAreaSelector;

  constructor(private readonly ctx: FeatureContext) {
    const requestState = () => this.sendState();
    this.overlays = new OverlayManager(ctx.locateCursor, ctx.platform.windows, requestState);
    this.selector = new AgentAreaSelector(ctx.locateCursor, ctx.platform.windows, { requestState, cancelled: () => this.cancelAgentAreaSelect() });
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
        detail: 'Drag a box around the agent UI (Esc cancels)',
        keywords: ['area'],
        run: () => this.selectAgentArea(),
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
        checked: () => this.showAgentArea,
        run: () => {
          this.showAgentArea = !this.showAgentArea;
          this.sendState();
          bus.emit('commands:changed');
        },
      },
    ));
  }

  private selectAgentArea(): void {
    if (this.mode === 'agentArea') return;
    this.modeBeforeAgentArea = this.mode;
    this.setMode('agentArea');
  }

  private setMode(next: Mode): void {
    const wasWhip = this.mode === 'whip';
    this.mode = next;
    if (next !== 'agentArea') this.selector.close();
    if (next === 'whip') {
      this.overlays.show();
    } else {
      this.overlays.hide();
      if (next === 'agentArea') this.selector.open();
    }
    // The selector windows request the state themselves after they load.
    if (next !== 'agentArea') this.sendState();
    if (wasWhip !== (next === 'whip')) this.ctx.bus.emit('whip:changed', next === 'whip');
    this.ctx.bus.emit('commands:changed');
  }

  private leaveAgentAreaSelect(): void {
    this.setMode(this.modeBeforeAgentArea === 'whip' ? 'whip' : 'off');
  }

  private cancelAgentAreaSelect(): void {
    if (this.mode === 'agentArea') this.leaveAgentAreaSelect();
  }

  private sendState(): void {
    const { area, words, config, mascot, isActive } = this.ctx;
    const base: BaseState = {
      mode: this.mode,
      agentArea: area.rect,
      showAgentArea: this.showAgentArea,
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
    s.add(onIpc<Rect>(IPC.setAgentArea, (e, r) => {
      if (this.mode !== 'agentArea' || r.width <= MIN_AREA_PX || r.height <= MIN_AREA_PX) return;
      const g = this.selector.toGlobal(e.sender, r);
      if (!g) return;
      this.leaveAgentAreaSelect();
      this.ctx.area.set(g);
      // The agent area is new. Send the mascot to it.
      this.ctx.mascot.respawn();
    }));
    s.add(onIpc<Rect | null>(IPC.dragUpdate, (e, r) => {
      if (this.mode === 'agentArea') this.selector.mirrorDrag(e.sender, r);
    }));
    s.add(onIpc(IPC.cancelAgentAreaSelect, () => this.cancelAgentAreaSelect()));
    // The active overlay found a hit on the mascot. Start the hurt and hop animation of the mascot.
    // All windows show the animation.
    s.add(onIpc(IPC.mascotHit, () => { this.ctx.mascot.hit(); }));
  }
}
