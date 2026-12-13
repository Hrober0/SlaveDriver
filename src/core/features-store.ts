import fs from 'fs';
import path from 'path';
import type { FeatureFlags } from '../shared/types';

/** The data about one feature in features.json. The app writes it into the file, so that the file explains itself. */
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
 * features.json tells which features are on. It is separate from config.json, so feature on/off
 * is in one small file (palette: "Features: switch on or off…"). A newly installed feature comes
 * into this file with its default. Thus it works without setup.
 */
export class FeaturesStore {
  private flags: FeatureFlags = {};

  constructor(readonly filePath: string, private readonly features: readonly FeatureEntry[]) {}

  get current(): FeatureFlags {
    return this.flags;
  }

  /** @param legacy the flags from config.json `features` (before v4). They are used if this file is new. */
  load(legacy?: FeatureFlags | null): FeatureFlags {
    let user: Raw | null = null;
    try {
      user = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        // The edit is not complete. Keep the last good state. Do not overwrite the file.
        console.error('Bad features.json, keeping current features:', (e as Error).message);
        return this.flags;
      }
    }
    const src: Raw = user ?? legacy ?? {};
    const flags: FeatureFlags = {};
    for (const f of this.features) flags[f.id] = typeof src[f.id] === 'boolean' ? (src[f.id] as boolean) : f.enabledByDefault;
    this.flags = flags;

    // Write the file in a stable shape. Unknown ids stay (example: a feature that is not in this build).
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

  /** Calls `onChange` after someone (the user or another program) saved the file. */
  watch(onChange: () => void): () => void {
    const fn = () => onChange();
    fs.watchFile(this.filePath, { interval: 500 }, fn);
    return () => fs.unwatchFile(this.filePath, fn);
  }
}
