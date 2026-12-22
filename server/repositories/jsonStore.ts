import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Minimal atomic JSON array store for local REST resource persistence.
 */
export class JsonCollectionStore<T> {
  private readonly filePath: string;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(dataDir: string, fileName: string) {
    this.filePath = path.join(dataDir, fileName);
  }

  async readAll(): Promise<T[]> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      throw err;
    }
  }

  async seedIfMissing(defaultItems: T[]): Promise<void> {
    try {
      await readFile(this.filePath, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        await this.writeAll(defaultItems);
        return;
      }
      throw err;
    }
  }

  async writeAll(items: T[]): Promise<void> {
    const task = this.writeQueue.then(async () => {
      await mkdir(path.dirname(this.filePath), { recursive: true });
      const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(tmpPath, JSON.stringify(items, null, 2), 'utf8');
      await rename(tmpPath, this.filePath);
    });
    this.writeQueue = task.catch(() => undefined);
    await task;
  }
}
