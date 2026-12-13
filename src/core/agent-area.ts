import { screen } from 'electron';
import type { Rect } from '../shared/geometry';
import type { ConfigStore } from './config-store';
import type { EventBus } from './event-bus';

/** Default agent area: right 30% of the primary display (where Claude Code usually sits in VS Code). */
function defaultArea(): Rect {
  const wa = screen.getPrimaryDisplay().workArea;
  const w = Math.round(wa.width * 0.3);
  return { x: wa.x + wa.width - w, y: wa.y, width: w, height: wa.height };
}

/** The screen region where the agent lives (and the mascot hops around). Stored in config.json. */
export class AgentArea {
  constructor(private readonly config: ConfigStore, private readonly bus: EventBus) {}

  get rect(): Rect {
    return this.config.config.target || defaultArea();
  }

  get isDefault(): boolean {
    return !this.config.config.target;
  }

  /** null resets to the default. */
  set(r: Rect | null): void {
    this.config.setTarget(r && {
      x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height),
    });
    this.bus.emit('area:changed', this.rect);
  }
}
