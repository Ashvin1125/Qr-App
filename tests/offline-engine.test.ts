import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import {
  calculateLayoutLocal,
  detectDuplicatesLocal,
  generateManifestCsvLocal,
  generatePrintPdfLocal,
  parseRawQrTextLocal,
} from '../src/lib/offlineEngine.js';
import type { CardTemplate, QrBatch, SheetConfig } from '../shared/types.js';

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('Offline Frontend Engine parity with REST API', () => {
  it('computes identical A4 rotated grid layout and detects Tepexia duplicates', async () => {
    const now = new Date().toISOString();
    const template: CardTemplate = {
      id: 'tpl-1',
      name: 'Tepexia CR80',
      imageDataUrl: SAMPLE_PNG_DATA_URL,
      cardWidthMm: 85.6,
      cardHeightMm: 54,
      cornerRadiusMm: 3.18,
      bleedMm: 2,
      qrSlot: { x: 0.52, y: 0.48, width: 0.4, height: 0.42, paddingPct: 5, cornerRadiusMm: 1.5 },
      createdAt: now,
      updatedAt: now,
    };
    const sheet: SheetConfig = {
      id: 'preset-a4',
      name: 'A4',
      sheetWidthMm: 210,
      sheetHeightMm: 297,
      marginTopMm: 5,
      marginRightMm: 5,
      marginBottomMm: 5,
      marginLeftMm: 5,
      gapXMm: 3,
      gapYMm: 3,
      allowRotate90: true,
      showCropMarks: true,
      showDieCutOutline: false,
      dpi: 300,
      createdAt: now,
      updatedAt: now,
    };

    const items = parseRawQrTextLocal(
      Array.from({ length: 10 }, (_, i) => `https://tepexia.com/r/OFF${String(i + 1).padStart(3, '0')}`).join('\n') +
        '\nhttps://tepexia.com/r/off001/',
    );
    const dup = detectDuplicatesLocal(items);
    assert.equal(items.length, 11);
    assert.equal(dup.duplicateCount, 1);

    const layout = calculateLayoutLocal(
      { cardWidthMm: template.cardWidthMm, cardHeightMm: template.cardHeightMm, bleedMm: template.bleedMm, qrSlot: template.qrSlot },
      sheet,
      items.length,
    );
    assert.equal(layout.rotated, true);
    assert.equal(layout.cardsPerSheet, 9);
    assert.equal(layout.totalSheets, 2);

    const batch: QrBatch = { id: 'b-1', name: 'Offline Run', items, ...dup, createdAt: now, updatedAt: now };
    const pdf = await generatePrintPdfLocal(template, sheet, batch, {
      showCropMarks: true,
      showDieCutOutline: true,
      showSheetFooter: true,
      showIdLabels: true,
    });
    assert.equal(pdf.pages, 2);
    assert.equal(pdf.cards, 11);
    const loaded = await PDFDocument.load(new Uint8Array(await pdf.blob.arrayBuffer()));
    assert.equal(loaded.getPageCount(), 2);

    const csv = generateManifestCsvLocal(template, sheet, batch);
    assert.equal(csv.trim().split('\n').length, 12);
  });
});
