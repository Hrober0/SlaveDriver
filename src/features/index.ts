import type { Feature } from '../core/feature';
import { agentsFeature } from './agents';
import { helpFeature } from './help';
import { mascotFeature } from './mascot';
import { paletteFeature } from './palette';
import { toastsFeature } from './toasts';
import { usageFeature } from './usage';
import { whipFeature } from './whip';

/**
 * All features of the app. Each feature is on until it is switched off in features.json (palette:
 * "Features: switch on or off…"). Any combination of features works. The order is the start order.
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
