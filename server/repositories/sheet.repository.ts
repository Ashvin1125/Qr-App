import type { SheetConfig } from '../../shared/types.js';
import { JsonCollectionStore } from './jsonStore.js';

function buildDefaultPresets(): SheetConfig[] {
  const now = new Date().toISOString();
  const base = {
    marginTopMm: 6.35,    // 0.25 in
    marginRightMm: 6.35,
    marginBottomMm: 6.35,
    marginLeftMm: 6.35,
    gapXMm: 3.175,        // 0.125 in
    gapYMm: 3.175,
    allowRotate90: true,
    showCropMarks: true,
    showDieCutOutline: false,
    dpi: 300 as const,
    createdAt: now,
    updatedAt: now,
  };

  return [
    {
      id: 'preset-2x4ft',
      name: '2 × 4 ft Sheet',
      sheetWidthMm: 609.6,
      sheetHeightMm: 1219.2,
      ...base,
    },
    {
      id: 'preset-2x3ft',
      name: '2 × 3 ft Sheet',
      sheetWidthMm: 609.6,
      sheetHeightMm: 914.4,
      ...base,
    },
    {
      id: 'preset-4x4ft',
      name: '4 × 4 ft Half Sheet',
      sheetWidthMm: 1219.2,
      sheetHeightMm: 1219.2,
      ...base,
    },
    {
      id: 'preset-4x8ft',
      name: '4 × 8 ft Full Sheet',
      sheetWidthMm: 1219.2,
      sheetHeightMm: 2438.4,
      ...base,
    },
    {
      id: 'preset-a4',
      name: 'A4 Sheet (210 × 297 mm)',
      sheetWidthMm: 210,
      sheetHeightMm: 297,
      ...base,
      marginTopMm: 5,
      marginRightMm: 5,
      marginBottomMm: 5,
      marginLeftMm: 5,
      gapXMm: 3,
      gapYMm: 3,
    },
    {
      id: 'preset-a3',
      name: 'A3 Sheet (297 × 420 mm)',
      sheetWidthMm: 297,
      sheetHeightMm: 420,
      ...base,
      marginTopMm: 5,
      marginRightMm: 5,
      marginBottomMm: 5,
      marginLeftMm: 5,
      gapXMm: 3,
      gapYMm: 3,
    },
    {
      id: 'preset-12x18',
      name: '12 × 18 in Press Sheet (304.8 × 457.2 mm)',
      sheetWidthMm: 304.8,
      sheetHeightMm: 457.2,
      ...base,
      marginTopMm: 5,
      marginRightMm: 5,
      marginBottomMm: 5,
      marginLeftMm: 5,
      gapXMm: 3,
      gapYMm: 3,
    },
    {
      id: 'preset-13x19',
      name: '13 × 19 in Super B / A3+ (330.2 × 482.6 mm)',
      sheetWidthMm: 330.2,
      sheetHeightMm: 482.6,
      ...base,
      marginTopMm: 5,
      marginRightMm: 5,
      marginBottomMm: 5,
      marginLeftMm: 5,
      gapXMm: 3,
      gapYMm: 3,
    },
  ];
}

export class SheetRepository {
  private readonly store: JsonCollectionStore<SheetConfig>;
  private seeded = false;

  constructor(dataDir: string) {
    this.store = new JsonCollectionStore<SheetConfig>(dataDir, 'sheets.json');
  }

  private async ensureSeeded(): Promise<void> {
    if (this.seeded) return;
    await this.store.seedIfMissing(buildDefaultPresets());
    this.seeded = true;
  }

  async findAll(): Promise<SheetConfig[]> {
    await this.ensureSeeded();
    return this.store.readAll();
  }

  async findById(id: string): Promise<SheetConfig | undefined> {
    await this.ensureSeeded();
    const items = await this.store.readAll();
    return items.find((item) => item.id === id);
  }

  async insert(sheet: SheetConfig): Promise<SheetConfig> {
    await this.ensureSeeded();
    const items = await this.store.readAll();
    items.push(sheet);
    await this.store.writeAll(items);
    return sheet;
  }

  async replace(updated: SheetConfig): Promise<SheetConfig | undefined> {
    await this.ensureSeeded();
    const items = await this.store.readAll();
    const index = items.findIndex((item) => item.id === updated.id);
    if (index === -1) return undefined;
    items[index] = updated;
    await this.store.writeAll(items);
    return updated;
  }

  async deleteById(id: string): Promise<boolean> {
    await this.ensureSeeded();
    const items = await this.store.readAll();
    const next = items.filter((item) => item.id !== id);
    if (next.length === items.length) return false;
    await this.store.writeAll(next);
    return true;
  }
}
