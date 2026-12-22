import type { QrBatch } from '../../shared/types.js';
import { JsonCollectionStore } from './jsonStore.js';

export class QrBatchRepository {
  private readonly store: JsonCollectionStore<QrBatch>;

  constructor(dataDir: string) {
    this.store = new JsonCollectionStore<QrBatch>(dataDir, 'qr-batches.json');
  }

  async findAll(): Promise<QrBatch[]> {
    return this.store.readAll();
  }

  async findById(id: string): Promise<QrBatch | undefined> {
    const items = await this.store.readAll();
    return items.find((item) => item.id === id);
  }

  async insert(batch: QrBatch): Promise<QrBatch> {
    const items = await this.store.readAll();
    items.push(batch);
    await this.store.writeAll(items);
    return batch;
  }

  async replace(updated: QrBatch): Promise<QrBatch | undefined> {
    const items = await this.store.readAll();
    const index = items.findIndex((item) => item.id === updated.id);
    if (index === -1) return undefined;
    items[index] = updated;
    await this.store.writeAll(items);
    return updated;
  }

  async deleteById(id: string): Promise<boolean> {
    const items = await this.store.readAll();
    const next = items.filter((item) => item.id !== id);
    if (next.length === items.length) return false;
    await this.store.writeAll(next);
    return true;
  }
}
