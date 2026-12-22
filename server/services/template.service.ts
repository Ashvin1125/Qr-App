import { randomUUID } from 'node:crypto';
import type { CardTemplate } from '../../shared/types.js';
import { HttpError } from '../middleware/errorHandler.js';
import { TemplateRepository } from '../repositories/template.repository.js';
import {
  qrSlotSchema,
  type CreateTemplateInput,
  type UpdateTemplateInput,
} from '../schemas/template.schema.js';

export class TemplateService {
  constructor(private readonly repo: TemplateRepository) {}

  async list(): Promise<CardTemplate[]> {
    return this.repo.findAll();
  }

  async getById(id: string): Promise<CardTemplate> {
    const template = await this.repo.findById(id);
    if (!template) {
      throw new HttpError(404, 'TEMPLATE_NOT_FOUND', `Template not found: ${id}`);
    }
    return template;
  }

  async create(input: CreateTemplateInput): Promise<CardTemplate> {
    const now = new Date().toISOString();
    const template: CardTemplate = {
      id: randomUUID(),
      name: input.name,
      imageDataUrl: input.imageDataUrl,
      cardWidthMm: input.cardWidthMm,
      cardHeightMm: input.cardHeightMm,
      cornerRadiusMm: input.cornerRadiusMm,
      bleedMm: input.bleedMm,
      qrSlot: input.qrSlot,
      createdAt: now,
      updatedAt: now,
    };
    return this.repo.insert(template);
  }

  async update(id: string, input: UpdateTemplateInput): Promise<CardTemplate> {
    const existing = await this.getById(id);

    const mergedQrSlot = input.qrSlot
      ? qrSlotSchema.parse({ ...existing.qrSlot, ...input.qrSlot })
      : existing.qrSlot;

    const updated: CardTemplate = {
      ...existing,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.imageDataUrl !== undefined ? { imageDataUrl: input.imageDataUrl } : {}),
      ...(input.cardWidthMm !== undefined ? { cardWidthMm: input.cardWidthMm } : {}),
      ...(input.cardHeightMm !== undefined ? { cardHeightMm: input.cardHeightMm } : {}),
      ...(input.cornerRadiusMm !== undefined ? { cornerRadiusMm: input.cornerRadiusMm } : {}),
      ...(input.bleedMm !== undefined ? { bleedMm: input.bleedMm } : {}),
      qrSlot: mergedQrSlot,
      updatedAt: new Date().toISOString(),
    };

    const saved = await this.repo.replace(updated);
    if (!saved) {
      throw new HttpError(404, 'TEMPLATE_NOT_FOUND', `Template not found: ${id}`);
    }
    return saved;
  }

  async remove(id: string): Promise<{ deleted: true; id: string }> {
    const deleted = await this.repo.deleteById(id);
    if (!deleted) {
      throw new HttpError(404, 'TEMPLATE_NOT_FOUND', `Template not found: ${id}`);
    }
    return { deleted: true, id };
  }
}
