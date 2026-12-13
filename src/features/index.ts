import type { Feature } from '../core/feature';
import { agentsFeature } from './agents';
import { helpFeature } from './help';
import { mascotFeature } from './mascot';
import { paletteFeature } from './palette';
import { toastsFeature } from './toasts';
import { usageFeature } from './usage';
import { whipFeature } from './whip';

/**
 * Every feature the app knows. All are on unless switched off in features.json (palette:
 * "Features: switch on or off…"), and they work in any combination. Order = start order.
 */
export const FEATURES: readonly Feature[] = [
  paletteFeature,
  whipFeature,
  mascotFeature,
  toastsFeature,
  agentsFeature,
  usageFeature,
  helpFeature,
];
