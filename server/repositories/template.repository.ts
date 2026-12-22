import type { CardTemplate } from '../../shared/types.js';
import { JsonCollectionStore } from './jsonStore.js';

export class TemplateRepository {
  private readonly store: JsonCollectionStore<CardTemplate>;

  constructor(dataDir: string) {
    this.store = new JsonCollectionStore<CardTemplate>(dataDir, 'templates.json');
  }

  async findAll(): Promise<CardTemplate[]> {
    return this.store.readAll();
  }

  async findById(id: string): Promise<CardTemplate | undefined> {
    const items = await this.store.readAll();
    return items.find((item) => item.id === id);
  }

  async insert(template: CardTemplate): Promise<CardTemplate> {
    const items = await this.store.readAll();
    items.push(template);
    await this.store.writeAll(items);
    return template;
  }

  async replace(updated: CardTemplate): Promise<CardTemplate | undefined> {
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
