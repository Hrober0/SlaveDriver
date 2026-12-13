import { screen } from 'electron';
import type { Rect } from '../shared/geometry';
import type { ConfigStore } from './config-store';
import type { EventBus } from './event-bus';

/** The default agent area is the right 30% of the primary display. Claude Code is usually there in VS Code. */
function defaultArea(): Rect {
  const wa = screen.getPrimaryDisplay().workArea;
  const w = Math.round(wa.width * 0.3);
  return { x: wa.x + wa.width - w, y: wa.y, width: w, height: wa.height };
}

/** The agent area: the screen rectangle of the agent UI. The mascot hops near it. It is stored in config.json (key `agentArea`). */
export class AgentArea {
  constructor(private readonly config: ConfigStore, private readonly bus: EventBus) {}

  get rect(): Rect {
    return this.config.config.agentArea || defaultArea();
  }

  get isDefault(): boolean {
    return !this.config.config.agentArea;
  }

  /** A null value resets the agent area to the default. */
  set(r: Rect | null): void {
    this.config.setAgentArea(r && {
      x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height),
    });
    this.bus.emit('area:changed', this.rect);
  }
}
