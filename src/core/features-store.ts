import fs from 'fs';
import path from 'path';
import type { FeatureFlags } from '../shared/types';

/** What features.json says about each feature (written into the file so it explains itself). */
export interface FeatureEntry {
  id: string;
  title: string;
  description: string;
  enabledByDefault: boolean;
}

const README =
  'Every installed feature is on unless set to false here. A feature that is off is gone: no ' +
  'commands, windows or shortcuts. Saving this file applies the change right away. "_about" ' +
  'is rewritten by the app; only the true/false values are yours.';

type Raw = Record<string, unknown>;

/**
 * features.json: which features are switched on. Kept apart from config.json so turning features
 * on and off is one small file (palette: "Features: switch on or off…"). Newly installed features
 * appear here with their default, so they work without any setup.
 */
export class FeaturesStore {
  private flags: FeatureFlags = {};

  constructor(readonly filePath: string, private readonly features: readonly FeatureEntry[]) {}

  get current(): FeatureFlags {
    return this.flags;
  }

  /** @param legacy flags from config.json `features` (before v4), used if this file is new. */
  load(legacy?: FeatureFlags | null): FeatureFlags {
    let user: Raw | null = null;
    try {
      user = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        // A half-typed edit: keep the last good state and do not overwrite the file.
        console.error('Bad features.json, keeping current features:', (e as Error).message);
        return this.flags;
      }
    }
    const src: Raw = user ?? legacy ?? {};
    const flags: FeatureFlags = {};
    for (const f of this.features) flags[f.id] = typeof src[f.id] === 'boolean' ? (src[f.id] as boolean) : f.enabledByDefault;
    this.flags = flags;

    // Write the file in a stable shape (keeps unknown ids, e.g. of a feature not built right now).
    const out: Raw = { _readme: README };
    for (const f of this.features) out[f.id] = flags[f.id];
    for (const [k, v] of Object.entries(user ?? {})) if (!(k in out) && !k.startsWith('_')) out[k] = v;
    out._about = Object.fromEntries(this.features.map((f) => [f.id, `${f.title}: ${f.description}`]));
    const text = `${JSON.stringify(out, null, 2)}\n`;
    let old = '';
    try { old = fs.readFileSync(this.filePath, 'utf8'); } catch { /* new */ }
    if (old !== text) {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, text);
    }
    return flags;
  }

  /** Calls back after the file was saved (by the user or anyone). */
  watch(onChange: () => void): () => void {
    const fn = () => onChange();
    fs.watchFile(this.filePath, { interval: 500 }, fn);
    return () => fs.unwatchFile(this.filePath, fn);
  }
}
