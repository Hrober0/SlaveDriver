import fs from 'fs';
import path from 'path';

/**
 * Small runtime state the app remembers between runs (where the mascot sits, ...). Unlike
 * config.json it is not meant to be edited by hand. Writes are debounced.
 */
export class StateStore {
  private data: Record<string, unknown> = {};
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly filePath: string) {
    try {
      this.data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch { /* first run or unreadable: start empty */ }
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
