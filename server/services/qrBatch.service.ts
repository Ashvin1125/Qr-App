import { randomUUID } from 'node:crypto';
import type { QrBatch, QrItem } from '../../shared/types.js';
import {
  detectDuplicates,
  extractTepexiaId,
  parseRawQrText,
} from '../engine/qrBatch.js';
import { HttpError } from '../middleware/errorHandler.js';
import { QrBatchRepository } from '../repositories/qrBatch.repository.js';
import type {
  AddQrItemsInput,
  CreateQrBatchInput,
  QrItemInput,
  ReorderQrItemsInput,
  SwapQrItemsInput,
  UpdateQrBatchInput,
} from '../schemas/qrBatch.schema.js';

function normalizeIncomingItem(input: QrItemInput): QrItem {
  const decodedText =
    input.decodedText ?? (input.sourceType === 'url' ? input.sourceValue : undefined);
  const autoLabel =
    input.label ??
    (decodedText ? extractTepexiaId(decodedText) : undefined) ??
    (input.sourceType === 'url' ? extractTepexiaId(input.sourceValue) : undefined);

  return {
    id: randomUUID(),
    ...(autoLabel ? { label: autoLabel } : {}),
    sourceType: input.sourceType,
    sourceValue: input.sourceValue,
    ...(decodedText ? { decodedText } : {}),
  };
}

function buildItemsFromInput(items?: QrItemInput[], rawText?: string): QrItem[] {
  const combined: QrItem[] = [];
  if (items) {
    combined.push(...items.map(normalizeIncomingItem));
  }
  if (rawText && rawText.trim().length > 0) {
    try {
      combined.push(...parseRawQrText(rawText));
    } catch (err) {
      throw new HttpError(
        400,
        'INVALID_QR_TEXT',
        err instanceof Error ? err.message : 'Unable to parse QR URL/CSV text',
      );
    }
  }
  if (combined.length === 0) {
    throw new HttpError(400, 'EMPTY_QR_BATCH', 'No valid QR items found in payload');
  }
  if (combined.length > 1000) {
    throw new HttpError(400, 'BATCH_TOO_LARGE', 'Maximum 1000 QR items per batch');
  }
  return combined;
}

function withDuplicateStats(batch: Omit<QrBatch, 'duplicates' | 'duplicateCount'>): QrBatch {
  const { duplicates, duplicateCount } = detectDuplicates(batch.items);
  return { ...batch, duplicates, duplicateCount };
}

export class QrBatchService {
  constructor(private readonly repo: QrBatchRepository) {}

  async list(): Promise<QrBatch[]> {
    return this.repo.findAll();
  }

  async getById(id: string): Promise<QrBatch> {
    const batch = await this.repo.findById(id);
    if (!batch) {
      throw new HttpError(404, 'QR_BATCH_NOT_FOUND', `QR batch not found: ${id}`);
    }
    return batch;
  }

  async create(input: CreateQrBatchInput): Promise<QrBatch> {
    const now = new Date().toISOString();
    const items = buildItemsFromInput(input.items, input.rawText);
    const batch = withDuplicateStats({
      id: randomUUID(),
      name: input.name,
      items,
      createdAt: now,
      updatedAt: now,
    });
    return this.repo.insert(batch);
  }

  async rename(id: string, input: UpdateQrBatchInput): Promise<QrBatch> {
    const existing = await this.getById(id);
    const updated: QrBatch = {
      ...existing,
      name: input.name,
      updatedAt: new Date().toISOString(),
    };
    const saved = await this.repo.replace(updated);
    if (!saved) {
      throw new HttpError(404, 'QR_BATCH_NOT_FOUND', `QR batch not found: ${id}`);
    }
    return saved;
  }

  async addItems(id: string, input: AddQrItemsInput): Promise<QrBatch> {
    const existing = await this.getById(id);
    const newItems = buildItemsFromInput(input.items, input.rawText);
    const nextItems = [...existing.items, ...newItems];
    if (nextItems.length > 1000) {
      throw new HttpError(400, 'BATCH_TOO_LARGE', 'Maximum 1000 QR items per batch');
    }
    const updated = withDuplicateStats({
      ...existing,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    });
    const saved = await this.repo.replace(updated);
    if (!saved) {
      throw new HttpError(404, 'QR_BATCH_NOT_FOUND', `QR batch not found: ${id}`);
    }
    return saved;
  }

  async swapItems(id: string, input: SwapQrItemsInput): Promise<QrBatch> {
    const existing = await this.getById(id);
    const { indexA, indexB } = input;
    if (indexA >= existing.items.length || indexB >= existing.items.length) {
      throw new HttpError(
        400,
        'INDEX_OUT_OF_RANGE',
        `Swap indices must be between 0 and ${existing.items.length - 1}`,
      );
    }
    const nextItems = [...existing.items];
    const tmp = nextItems[indexA];
    nextItems[indexA] = nextItems[indexB];
    nextItems[indexB] = tmp;

    const updated = withDuplicateStats({
      ...existing,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    });
    const saved = await this.repo.replace(updated);
    if (!saved) {
      throw new HttpError(404, 'QR_BATCH_NOT_FOUND', `QR batch not found: ${id}`);
    }
    return saved;
  }

  async reorderItems(id: string, input: ReorderQrItemsInput): Promise<QrBatch> {
    const existing = await this.getById(id);
    const byId = new Map(existing.items.map((item) => [item.id, item]));
    const uniqueRequested = new Set(input.orderedItemIds);

    if (
      input.orderedItemIds.length !== existing.items.length ||
      uniqueRequested.size !== existing.items.length ||
      input.orderedItemIds.some((itemId) => !byId.has(itemId))
    ) {
      throw new HttpError(
        400,
        'INVALID_REORDER',
        'orderedItemIds must contain every item ID in the batch exactly once',
      );
    }

    const nextItems = input.orderedItemIds.map((itemId) => byId.get(itemId)!);
    const updated = withDuplicateStats({
      ...existing,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    });
    const saved = await this.repo.replace(updated);
    if (!saved) {
      throw new HttpError(404, 'QR_BATCH_NOT_FOUND', `QR batch not found: ${id}`);
    }
    return saved;
  }

  async removeItem(id: string, itemId: string): Promise<QrBatch> {
    const existing = await this.getById(id);
    const nextItems = existing.items.filter((item) => item.id !== itemId);
    if (nextItems.length === existing.items.length) {
      throw new HttpError(404, 'QR_ITEM_NOT_FOUND', `QR item not found: ${itemId}`);
    }
    const updated = withDuplicateStats({
      ...existing,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    });
    const saved = await this.repo.replace(updated);
    if (!saved) {
      throw new HttpError(404, 'QR_BATCH_NOT_FOUND', `QR batch not found: ${id}`);
    }
    return saved;
  }

  async remove(id: string): Promise<{ deleted: true; id: string }> {
    const deleted = await this.repo.deleteById(id);
    if (!deleted) {
      throw new HttpError(404, 'QR_BATCH_NOT_FOUND', `QR batch not found: ${id}`);
    }
    return { deleted: true, id };
  }
}
