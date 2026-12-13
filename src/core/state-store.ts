import fs from 'fs';
import path from 'path';

/**
 * state.json: small state that the app remembers between runs (mascot position, ...). This file is
 * not for edits by hand (config.json is). Writes are debounced.
 */
export class StateStore {
  private data: Record<string, unknown> = {};
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly filePath: string) {
    try {
      this.data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch { /* first run or file cannot be read: start empty */ }
  }

  get<T>(key: string): T | undefined {
    return this.data[key] as T | undefined;
  }

  set(key: string, value: unknown): void {
    this.data[key] = value;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 500);
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2));
    } catch (e) {
      console.error('Could not save state:', (e as Error).message);
    }
  }
}
