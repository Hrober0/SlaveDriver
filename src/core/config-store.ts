import fs from 'fs';
import path from 'path';
import type { Rect } from '../shared/geometry';
import type { Config } from '../shared/types';

const CONFIG_VERSION = 6;

export const DEFAULT_CONFIG: Config = {
  version: CONFIG_VERSION,
  // All shortcuts are here. The key is the command id. Set a shortcut to "" to unbind it. Add a
  // command id (see the palette) to bind it.
  shortcuts: {
    'palette.open': 'CommandOrControl+Alt+Space',
    'whip.toggle': 'CommandOrControl+Alt+W',
    'area.select': 'CommandOrControl+Alt+T',
    'help.show': '',
  },
  agentArea: null,
  whipTheMascot: true,
  speak: true,
  sound: true,
  hitSpeed: 1800,     // px/s: the tip speed for a hit
  crackSpeed: 2400,   // px/s: the tip speed for a crack (effect and sound; only after a flick, see rope.ts)
  hitCooldownMs: 700,
  whip: {
    segments: 34,
    segmentLength: 10,
    handleSegments: 4,
    gravity: 1100,    // px/s^2
    damping: 0.994,   // part of the linear velocity kept per physics step (240 Hz)
    drag: 0.0025,     // quadratic air drag: fast parts slow down more
    stiffness: 0.35,  // bending stiffness at the handle; it decreases to almost zero at the tip
    iterations: 20,
  },
};

type Raw = Record<string, unknown>;

/** Step N upgrades a version-N config to N+1. */
const MIGRATIONS: Record<number, (c: Raw) => void> = {
  // v1 -> v2: The whip tuning changed. Remove the old values. Some keys moved to the launch flag or to words.json.
  1: (c) => {
    for (const k of ['hitSpeed', 'crackSpeed', 'hitCooldownMs', 'whip', 'showTarget', 'wordsA', 'wordsB']) delete c[k];
  },
  // v2 -> v3: The key of a shortcut is now the command id. `mascot` is now the section of the mascot feature.
  2: (c) => {
    if (typeof c.mascot === 'boolean') c.whipTheMascot = c.mascot;
    delete c.mascot;
    const old = (c.shortcuts || {}) as Raw;
    const next: Raw = {};
    if ('toggle' in old) next['whip.toggle'] = old.toggle;
    if ('setTarget' in old) next['area.select'] = old.setTarget;
    c.shortcuts = next;
  },
  // v3 -> v4: Feature on/off moved to features.json. ConfigStore.legacyFeatures gives the old values to it.
  3: (c) => {
    delete c.features;
  },
  // v4 -> v5: A crack now needs a real flick. The old crack threshold was higher to prevent false
  // cracks. This step lowers it, if the user did not change it.
  4: (c) => {
    if (c.crackSpeed === 2800) c.crackSpeed = 2400;
  },
  // v5 -> v6: The key `target` is now `agentArea` (RULES.md glossary).
  5: (c) => {
    if ('target' in c) c.agentArea = c.target;
    delete c.target;
  },
};

const isPlainObject = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Loads, migrates and saves config.json. Each feature adds the defaults of its section with
 * `defineSection` before `load`. A section is merged with its defaults one level deep.
 */
export class ConfigStore {
  private current: Config = structuredClone(DEFAULT_CONFIG);
  private sections: Raw = {};

  /** The config.json `features` from before v4. features.json starts from these values. */
  legacyFeatures: Record<string, boolean> | null = null;

  constructor(readonly filePath: string) {}

  get config(): Config {
    return this.current;
  }

  defineSection(name: string, defaults: Raw): void {
    this.sections[name] = defaults;
  }

  /** Gives the section of one feature. The caller sets the type. */
  section<T>(name: string): T {
    return this.current[name] as T;
  }

  load(): Config {
    let user: Raw = {};
    let exists = true;
    try {
      user = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    } catch (e) {
      exists = false;
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.error('Bad config.json, using defaults:', (e as Error).message);
        // Keep a copy of the broken file. Do not overwrite the edit of the user.
        try { fs.copyFileSync(this.filePath, `${this.filePath}.broken`); } catch { /* ignore */ }
      }
    }
    let version = Number(user.version) || 1;
    if (version < 4 && isPlainObject(user.features)) this.legacyFeatures = user.features as Record<string, boolean>;
    const outdated = version < CONFIG_VERSION;
    for (; version < CONFIG_VERSION; version++) MIGRATIONS[version]?.(user);
    user.version = CONFIG_VERSION;

    const defaults: Raw = { ...structuredClone(DEFAULT_CONFIG), ...structuredClone(this.sections) };
    const merged: Raw = { ...defaults, ...user };
    for (const [k, d] of Object.entries(defaults)) {
      if (isPlainObject(d)) merged[k] = { ...d, ...(isPlainObject(user[k]) ? user[k] : {}) };
    }
    this.current = merged as Config;
    // Write the file again. Then new sections and keys are in the file, and the user can edit them.
    if (outdated || !exists || this.missingKeys(user, defaults)) this.save();
    return this.current;
  }

  save(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.current, null, 2));
  }

  setAgentArea(area: Rect | null): void {
    this.current.agentArea = area;
    this.save();
  }

  private missingKeys(user: Raw, defaults: Raw): boolean {
    return Object.keys(defaults).some((k) => !(k in user)
      || (isPlainObject(defaults[k]) && isPlainObject(user[k])
        && Object.keys(defaults[k] as Raw).some((kk) => !(kk in (user[k] as Raw)))));
  }
}
