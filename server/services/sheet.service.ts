import { randomUUID } from 'node:crypto';
import type { SheetConfig } from '../../shared/types.js';
import { HttpError } from '../middleware/errorHandler.js';
import { SheetRepository } from '../repositories/sheet.repository.js';
import {
  createSheetSchema,
  type CreateSheetInput,
  type UpdateSheetInput,
} from '../schemas/sheet.schema.js';

export class SheetService {
  constructor(private readonly repo: SheetRepository) {}

  async list(): Promise<SheetConfig[]> {
    return this.repo.findAll();
  }

  async getById(id: string): Promise<SheetConfig> {
    const sheet = await this.repo.findById(id);
    if (!sheet) {
      throw new HttpError(404, 'SHEET_NOT_FOUND', `Sheet preset not found: ${id}`);
    }
    return sheet;
  }

  async create(input: CreateSheetInput): Promise<SheetConfig> {
    const now = new Date().toISOString();
    const sheet: SheetConfig = {
      id: randomUUID(),
      ...input,
      createdAt: now,
      updatedAt: now,
    };
    return this.repo.insert(sheet);
  }

  async update(id: string, input: UpdateSheetInput): Promise<SheetConfig> {
    const existing = await this.getById(id);
    const merged = {
      ...existing,
      ...input,
      updatedAt: new Date().toISOString(),
    };

    // Re-validate merged sheet dimensions vs margins
    createSheetSchema.parse({
      name: merged.name,
      sheetWidthMm: merged.sheetWidthMm,
      sheetHeightMm: merged.sheetHeightMm,
      marginTopMm: merged.marginTopMm,
      marginRightMm: merged.marginRightMm,
      marginBottomMm: merged.marginBottomMm,
      marginLeftMm: merged.marginLeftMm,
      gapXMm: merged.gapXMm,
      gapYMm: merged.gapYMm,
      allowRotate90: merged.allowRotate90,
      showCropMarks: merged.showCropMarks,
      showDieCutOutline: merged.showDieCutOutline,
      dpi: merged.dpi,
    });

    const saved = await this.repo.replace(merged);
    if (!saved) {
      throw new HttpError(404, 'SHEET_NOT_FOUND', `Sheet preset not found: ${id}`);
    }
    return saved;
  }

  async remove(id: string): Promise<{ deleted: true; id: string }> {
    const deleted = await this.repo.deleteById(id);
    if (!deleted) {
      throw new HttpError(404, 'SHEET_NOT_FOUND', `Sheet preset not found: ${id}`);
    }
    return { deleted: true, id };
  }
}
