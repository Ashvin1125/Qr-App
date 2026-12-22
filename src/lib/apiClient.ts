import { openDB, type IDBPDatabase } from 'idb';
import type {
  ApiResponse,
  CardTemplate,
  LayoutCalculationResult,
  QrBatch,
  QrItem,
  QrSlot,
  SheetConfig,
} from '../../shared/types';
import {
  calculateLayoutLocal,
  detectDuplicatesLocal,
  generateManifestCsvLocal,
  generatePrintPdfLocal,
  parseRawQrTextLocal,
  type LocalCardInput,
  type LocalSheetInput,
} from './offlineEngine';
import { extractTepexiaId } from './qrImport';

export type ConnectionMode = 'api' | 'offline';

const API_BASE = '/api/v1';

interface SheetFlowDb {
  templates: { key: string; value: CardTemplate };
  sheets: { key: string; value: SheetConfig };
  batches: { key: string; value: QrBatch };
}

let dbPromise: Promise<IDBPDatabase<SheetFlowDb>> | null = null;

function defaultSheets(): SheetConfig[] {
  const now = new Date().toISOString();
  const base = {
    marginTopMm: 6.35,
    marginRightMm: 6.35,
    marginBottomMm: 6.35,
    marginLeftMm: 6.35,
    gapXMm: 3.175,
    gapYMm: 3.175,
    allowRotate90: true,
    showCropMarks: true,
    showDieCutOutline: false,
    dpi: 300 as const,
    createdAt: now,
    updatedAt: now,
  };
  return [
    { id: 'preset-2x4ft', name: '2 × 4 ft Sheet', sheetWidthMm: 609.6, sheetHeightMm: 1219.2, ...base },
    { id: 'preset-2x3ft', name: '2 × 3 ft Sheet', sheetWidthMm: 609.6, sheetHeightMm: 914.4, ...base },
    { id: 'preset-4x4ft', name: '4 × 4 ft Half Sheet', sheetWidthMm: 1219.2, sheetHeightMm: 1219.2, ...base },
    { id: 'preset-4x8ft', name: '4 × 8 ft Full Sheet', sheetWidthMm: 1219.2, sheetHeightMm: 2438.4, ...base },
    { id: 'preset-a4', name: 'A4 Sheet (210 × 297 mm)', sheetWidthMm: 210, sheetHeightMm: 297, ...base, marginTopMm: 5, marginRightMm: 5, marginBottomMm: 5, marginLeftMm: 5, gapXMm: 3, gapYMm: 3 },
    { id: 'preset-a3', name: 'A3 Sheet (297 × 420 mm)', sheetWidthMm: 297, sheetHeightMm: 420, ...base, marginTopMm: 5, marginRightMm: 5, marginBottomMm: 5, marginLeftMm: 5, gapXMm: 3, gapYMm: 3 },
    { id: 'preset-12x18', name: '12 × 18 in Press Sheet (304.8 × 457.2 mm)', sheetWidthMm: 304.8, sheetHeightMm: 457.2, ...base, marginTopMm: 5, marginRightMm: 5, marginBottomMm: 5, marginLeftMm: 5, gapXMm: 3, gapYMm: 3 },
    { id: 'preset-13x19', name: '13 × 19 in Super B / A3+ (330.2 × 482.6 mm)', sheetWidthMm: 330.2, sheetHeightMm: 482.6, ...base, marginTopMm: 5, marginRightMm: 5, marginBottomMm: 5, marginLeftMm: 5, gapXMm: 3, gapYMm: 3 },
  ];
}

async function getDb(): Promise<IDBPDatabase<SheetFlowDb>> {
  if (!dbPromise) {
    dbPromise = openDB<SheetFlowDb>('tepexia-sheetflow-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('templates')) db.createObjectStore('templates', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('sheets')) db.createObjectStore('sheets', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('batches')) db.createObjectStore('batches', { keyPath: 'id' });
      },
    }).then(async (db) => {
      const count = await db.count('sheets');
      if (count === 0) {
        const tx = db.transaction('sheets', 'readwrite');
        for (const s of defaultSheets()) await tx.store.put(s);
        await tx.done;
      }
      return db;
    });
  }
  return dbPromise;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const payload = (await res.json()) as ApiResponse<T>;
  if (!res.ok || !payload.success) {
    const message = payload.success ? `HTTP ${res.status}` : payload.error.message;
    throw new Error(message);
  }
  return payload.data;
}

export async function probeApiHealth(): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 1400);
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: ctrl.signal });
    if (!res.ok) return false;
    const json = (await res.json()) as ApiResponse<unknown>;
    return json.success === true;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface CreateTemplatePayload {
  name: string;
  imageDataUrl: string;
  cardWidthMm: number;
  cardHeightMm: number;
  cornerRadiusMm: number;
  bleedMm: number;
  qrSlot: QrSlot;
}

export interface CreateSheetPayload {
  name: string;
  sheetWidthMm: number;
  sheetHeightMm: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  gapXMm: number;
  gapYMm: number;
  allowRotate90: boolean;
  showCropMarks: boolean;
  showDieCutOutline: boolean;
  dpi: 150 | 300 | 600;
}

export interface QrItemPayload {
  sourceType: 'url' | 'image';
  sourceValue: string;
  label?: string;
  decodedText?: string;
}

function buildLocalItems(items?: QrItemPayload[], rawText?: string): QrItem[] {
  const out: QrItem[] = [];
  if (items) {
    for (const i of items) {
      const decoded = i.decodedText ?? (i.sourceType === 'url' ? i.sourceValue : undefined);
      const label = i.label ?? (decoded ? extractTepexiaId(decoded) : undefined);
      out.push({
        id: makeUuid(),
        ...(label ? { label } : {}),
        sourceType: i.sourceType,
        sourceValue: i.sourceValue,
        ...(decoded ? { decodedText: decoded } : {}),
      });
    }
  }
  if (rawText && rawText.trim().length > 0) {
    out.push(...parseRawQrTextLocal(rawText));
  }
  if (out.length === 0) throw new Error('Add at least one QR URL or image');
  return out;
}

export function createApiClient(mode: ConnectionMode) {
  return {
    mode,

    templates: {
      async list(): Promise<CardTemplate[]> {
        if (mode === 'api') return requestJson<CardTemplate[]>('/templates');
        return (await getDb()).getAll('templates');
      },
      async create(payload: CreateTemplatePayload): Promise<CardTemplate> {
        if (mode === 'api') {
          return requestJson<CardTemplate>('/templates', { method: 'POST', body: JSON.stringify(payload) });
        }
        const now = new Date().toISOString();
        const item: CardTemplate = { id: makeUuid(), ...payload, createdAt: now, updatedAt: now };
        await (await getDb()).put('templates', item);
        return item;
      },
      async update(id: string, payload: Partial<CreateTemplatePayload>): Promise<CardTemplate> {
        if (mode === 'api') {
          return requestJson<CardTemplate>(`/templates/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        }
        const db = await getDb();
        const existing = await db.get('templates', id);
        if (!existing) throw new Error('Template not found');
        const updated: CardTemplate = {
          ...existing,
          ...payload,
          qrSlot: payload.qrSlot ? { ...existing.qrSlot, ...payload.qrSlot } : existing.qrSlot,
          updatedAt: new Date().toISOString(),
        };
        await db.put('templates', updated);
        return updated;
      },
      async remove(id: string): Promise<void> {
        if (mode === 'api') {
          await requestJson(`/templates/${id}`, { method: 'DELETE' });
          return;
        }
        await (await getDb()).delete('templates', id);
      },
    },

    sheets: {
      async list(): Promise<SheetConfig[]> {
        if (mode === 'api') return requestJson<SheetConfig[]>('/sheets');
        return (await getDb()).getAll('sheets');
      },
      async create(payload: CreateSheetPayload): Promise<SheetConfig> {
        if (mode === 'api') {
          return requestJson<SheetConfig>('/sheets', { method: 'POST', body: JSON.stringify(payload) });
        }
        const now = new Date().toISOString();
        const item: SheetConfig = { id: makeUuid(), ...payload, createdAt: now, updatedAt: now };
        await (await getDb()).put('sheets', item);
        return item;
      },
      async update(id: string, payload: Partial<CreateSheetPayload>): Promise<SheetConfig> {
        if (mode === 'api') {
          return requestJson<SheetConfig>(`/sheets/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        }
        const db = await getDb();
        const existing = await db.get('sheets', id);
        if (!existing) throw new Error('Sheet preset not found');
        const updated: SheetConfig = { ...existing, ...payload, updatedAt: new Date().toISOString() };
        await db.put('sheets', updated);
        return updated;
      },
      async remove(id: string): Promise<void> {
        if (mode === 'api') {
          await requestJson(`/sheets/${id}`, { method: 'DELETE' });
          return;
        }
        await (await getDb()).delete('sheets', id);
      },
    },

    layouts: {
      async calculate(card: LocalCardInput, sheet: LocalSheetInput, itemCount?: number): Promise<LayoutCalculationResult> {
        if (mode === 'api') {
          return requestJson<LayoutCalculationResult>('/layouts/calculate', {
            method: 'POST',
            body: JSON.stringify({ card, sheet, itemCount }),
          });
        }
        return calculateLayoutLocal(card, sheet, itemCount);
      },
    },

    batches: {
      async list(): Promise<QrBatch[]> {
        if (mode === 'api') return requestJson<QrBatch[]>('/qr-batches');
        return (await getDb()).getAll('batches');
      },
      async create(payload: { name: string; items?: QrItemPayload[]; rawText?: string }): Promise<QrBatch> {
        if (mode === 'api') {
          return requestJson<QrBatch>('/qr-batches', { method: 'POST', body: JSON.stringify(payload) });
        }
        const items = buildLocalItems(payload.items, payload.rawText);
        const dup = detectDuplicatesLocal(items);
        const now = new Date().toISOString();
        const batch: QrBatch = { id: makeUuid(), name: payload.name, items, ...dup, createdAt: now, updatedAt: now };
        await (await getDb()).put('batches', batch);
        return batch;
      },
      async addItems(id: string, payload: { items?: QrItemPayload[]; rawText?: string }): Promise<QrBatch> {
        if (mode === 'api') {
          return requestJson<QrBatch>(`/qr-batches/${id}/items`, { method: 'POST', body: JSON.stringify(payload) });
        }
        const db = await getDb();
        const existing = await db.get('batches', id);
        if (!existing) throw new Error('QR batch not found');
        const nextItems = [...existing.items, ...buildLocalItems(payload.items, payload.rawText)];
        const updated: QrBatch = {
          ...existing,
          items: nextItems,
          ...detectDuplicatesLocal(nextItems),
          updatedAt: new Date().toISOString(),
        };
        await db.put('batches', updated);
        return updated;
      },
      async swap(id: string, indexA: number, indexB: number): Promise<QrBatch> {
        if (mode === 'api') {
          return requestJson<QrBatch>(`/qr-batches/${id}/swap`, {
            method: 'POST',
            body: JSON.stringify({ indexA, indexB }),
          });
        }
        const db = await getDb();
        const existing = await db.get('batches', id);
        if (!existing) throw new Error('QR batch not found');
        const nextItems = [...existing.items];
        const tmp = nextItems[indexA];
        nextItems[indexA] = nextItems[indexB];
        nextItems[indexB] = tmp;
        const updated: QrBatch = {
          ...existing,
          items: nextItems,
          ...detectDuplicatesLocal(nextItems),
          updatedAt: new Date().toISOString(),
        };
        await db.put('batches', updated);
        return updated;
      },
      async removeItem(id: string, itemId: string): Promise<QrBatch> {
        if (mode === 'api') {
          return requestJson<QrBatch>(`/qr-batches/${id}/items/${itemId}`, { method: 'DELETE' });
        }
        const db = await getDb();
        const existing = await db.get('batches', id);
        if (!existing) throw new Error('QR batch not found');
        const nextItems = existing.items.filter((i: QrItem) => i.id !== itemId);
        const updated: QrBatch = {
          ...existing,
          items: nextItems,
          ...detectDuplicatesLocal(nextItems),
          updatedAt: new Date().toISOString(),
        };
        await db.put('batches', updated);
        return updated;
      },
      async remove(id: string): Promise<void> {
        if (mode === 'api') {
          await requestJson(`/qr-batches/${id}`, { method: 'DELETE' });
          return;
        }
        await (await getDb()).delete('batches', id);
      },
    },

    exports: {
      async pdf(
        template: CardTemplate,
        sheet: SheetConfig,
        batch: QrBatch,
        options: { showCropMarks: boolean; showDieCutOutline: boolean; showSheetFooter: boolean; showIdLabels: boolean; filename: string },
      ): Promise<{ blob: Blob; filename: string; pages: number; cards: number }> {
        if (mode === 'api') {
          const res = await fetch(`${API_BASE}/exports/pdf`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ templateId: template.id, sheetId: sheet.id, batchId: batch.id, ...options }),
          });
          if (!res.ok) {
            const err = (await res.json().catch(() => null)) as ApiResponse<never> | null;
            throw new Error(err && !err.success ? err.error.message : `Export failed (${res.status})`);
          }
          return {
            blob: await res.blob(),
            filename: `${options.filename}.pdf`,
            pages: Number(res.headers.get('x-sheetflow-pages') ?? 1),
            cards: Number(res.headers.get('x-sheetflow-cards') ?? batch.items.length),
          };
        }
        const local = await generatePrintPdfLocal(template, sheet, batch, options);
        return { ...local, filename: `${options.filename}.pdf` };
      },

      async manifest(
        template: CardTemplate,
        sheet: SheetConfig,
        batch: QrBatch,
        filename: string,
      ): Promise<{ blob: Blob; filename: string }> {
        if (mode === 'api') {
          const res = await fetch(`${API_BASE}/exports/manifest`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ templateId: template.id, sheetId: sheet.id, batchId: batch.id, filename }),
          });
          if (!res.ok) throw new Error(`Manifest export failed (${res.status})`);
          return { blob: await res.blob(), filename: `${filename}.csv` };
        }
        const csv = generateManifestCsvLocal(template, sheet, batch);
        return { blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename: `${filename}.csv` };
      },
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
