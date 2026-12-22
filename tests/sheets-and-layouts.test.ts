import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/app.js';
import { ftToMm, inToMm, mmToFt, mmToIn, mmToPt, mmToPx } from '../server/engine/units.js';
import type {
  ApiError,
  ApiSuccess,
  CardTemplate,
  LayoutCalculationResult,
  SheetConfig,
} from '../shared/types.js';

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function startServer(dataDir: string): Promise<{ server: Server; baseUrl: string }> {
  const app = createApp({ dataDir });
  let server!: Server;
  let baseUrl = '';
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert(addr && typeof addr !== 'string');
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
  return { server, baseUrl };
}

describe('Units conversion helpers', () => {
  it('converts accurately between mm, inches, feet, PDF pt, and pixels', () => {
    assert.equal(inToMm(1), 25.4);
    assert.equal(mmToIn(25.4), 1);
    assert.equal(ftToMm(1), 304.8);
    assert.equal(mmToFt(304.8), 1);
    assert.equal(ftToMm(4), 1219.2);
    assert.ok(Math.abs(mmToPt(25.4) - 72) < 1e-9);
    assert.equal(mmToPx(25.4, 300), 300);
  });
});

describe('Sheets & Layout Grid REST API', () => {
  let tempDir: string;
  let server: Server;
  let baseUrl: string;
  let createdSheetId = '';
  let createdTemplateId = '';

  before(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), 'sheetflow-sheets-'));
    const started = await startServer(tempDir);
    server = started.server;
    baseUrl = started.baseUrl;

    const tplRes = await fetch(`${baseUrl}/api/v1/templates`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Tepexia CR80 Card',
        imageDataUrl: SAMPLE_PNG_DATA_URL,
        cardWidthMm: 85.6,
        cardHeightMm: 54,
        cornerRadiusMm: 3.18,
        bleedMm: 2,
        qrSlot: {
          x: 0.52,
          y: 0.48,
          width: 0.4,
          height: 0.42,
          paddingPct: 5,
          cornerRadiusMm: 1.5,
        },
      }),
    });
    const tplBody = (await tplRes.json()) as ApiSuccess<CardTemplate>;
    createdTemplateId = tplBody.data.id;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await rm(tempDir, { recursive: true, force: true });
  });

  it('GET /api/v1/sheets seeds default feet sheets (2x4, 2x3, 4x4, 4x8 ft) plus A4/A3/press presets', async () => {
    const res = await fetch(`${baseUrl}/api/v1/sheets`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiSuccess<SheetConfig[]>;
    assert.equal(body.success, true);
    assert.equal(body.meta?.count, 8);
    const ids = body.data.map((s) => s.id);
    assert.ok(ids.includes('preset-2x4ft'));
    assert.ok(ids.includes('preset-2x3ft'));
    assert.ok(ids.includes('preset-4x4ft'));
    assert.ok(ids.includes('preset-4x8ft'));
    assert.ok(ids.includes('preset-a4'));
    assert.ok(ids.includes('preset-a3'));
    assert.ok(ids.includes('preset-12x18'));
    assert.ok(ids.includes('preset-13x19'));
  });

  it('POST /api/v1/layouts/calculate places 4×4 in cards onto a 4×8 ft sheet', async () => {
    const res = await fetch(`${baseUrl}/api/v1/layouts/calculate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        card: {
          cardWidthMm: inToMm(4),
          cardHeightMm: inToMm(4),
          bleedMm: 0,
          qrSlot: { x: 0.52, y: 0.48, width: 0.4, height: 0.4, paddingPct: 6, cornerRadiusMm: 0 },
        },
        sheetId: 'preset-4x8ft',
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiSuccess<LayoutCalculationResult>;
    // 4ft = 48in wide, usable ~47.5in; gap 0.125in -> 11 cols x 23 rows = 253 cards
    assert.equal(body.data.cols, 11);
    assert.equal(body.data.rows, 23);
    assert.equal(body.data.cardsPerSheet, 253);
  });

  it('POST/PATCH/DELETE /api/v1/sheets handles custom presets and validates margins', async () => {
    const badRes = await fetch(`${baseUrl}/api/v1/sheets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Impossible Margins',
        sheetWidthMm: 100,
        sheetHeightMm: 100,
        marginLeftMm: 60,
        marginRightMm: 50,
      }),
    });
    assert.equal(badRes.status, 400);

    const createRes = await fetch(`${baseUrl}/api/v1/sheets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Custom Acrylic 300x400',
        sheetWidthMm: 300,
        sheetHeightMm: 400,
        marginTopMm: 10,
        marginRightMm: 10,
        marginBottomMm: 10,
        marginLeftMm: 10,
        gapXMm: 4,
        gapYMm: 4,
        dpi: 300,
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as ApiSuccess<SheetConfig>;
    createdSheetId = created.data.id;
    assert.equal(createRes.headers.get('location'), `/api/v1/sheets/${createdSheetId}`);

    // Reject PATCH that breaks margins vs width
    const badPatch = await fetch(`${baseUrl}/api/v1/sheets/${createdSheetId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ marginLeftMm: 200, marginRightMm: 150 }),
    });
    assert.equal(badPatch.status, 400);

    const okPatch = await fetch(`${baseUrl}/api/v1/sheets/${createdSheetId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ showDieCutOutline: true, dpi: 600 }),
    });
    assert.equal(okPatch.status, 200);
    const patched = (await okPatch.json()) as ApiSuccess<SheetConfig>;
    assert.equal(patched.data.showDieCutOutline, true);
    assert.equal(patched.data.dpi, 600);

    const delRes = await fetch(`${baseUrl}/api/v1/sheets/${createdSheetId}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
    const getDeleted = await fetch(`${baseUrl}/api/v1/sheets/${createdSheetId}`);
    assert.equal(getDeleted.status, 404);
  });

  it('POST /api/v1/layouts/calculate computes A4 layout by templateId + sheetId with pagination', async () => {
    const res = await fetch(`${baseUrl}/api/v1/layouts/calculate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        templateId: createdTemplateId,
        sheetId: 'preset-a4',
        itemCount: 25,
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiSuccess<LayoutCalculationResult>;
    const layout = body.data;

    // CR80 (85.6x54 + 2mm bleed = 89.6x58) on A4 usable (200x287), gap 3mm:
    // Normal: cols = floor(203/92.6) = 2, rows = floor(290/61) = 4 => 8/sheet
    // Rotated: cols = floor(203/61) = 3, rows = floor(290/92.6) = 3 => 9/sheet (wins!)
    assert.equal(layout.orientationComparison.normal.perSheet, 8);
    assert.equal(layout.orientationComparison.rotated.perSheet, 9);
    assert.equal(layout.rotated, true);
    assert.equal(layout.cardsPerSheet, 9);
    assert.equal(layout.totalSheets, 3);
    assert.equal(layout.itemCount, 25);
    assert.equal(layout.slots.length, 25);
    assert.ok(layout.utilizationPct > 60 && layout.utilizationPct < 80);

    // First slot is centered with rotated trim dimensions (54 x 85.6)
    const first = layout.slots[0];
    assert.equal(first.sheetIndex, 0);
    assert.equal(first.rotated, true);
    assert.equal(first.trimBox.widthMm, 54);
    assert.equal(first.trimBox.heightMm, 85.6);
    // QR box is always a square inside qrSlotBox
    assert.equal(first.qrCodeBox.widthMm, first.qrCodeBox.heightMm);
    assert.ok(first.qrCodeBox.xMm >= first.qrSlotBox.xMm);
    assert.ok(first.qrCodeBox.yMm >= first.qrSlotBox.yMm);

    // Last slot (index 24) lands on sheet 2
    assert.equal(layout.slots[24].sheetIndex, 2);
  });

  it('POST /api/v1/layouts/calculate respects allowRotate90 = false', async () => {
    const res = await fetch(`${baseUrl}/api/v1/layouts/calculate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        card: {
          cardWidthMm: 85.6,
          cardHeightMm: 54,
          bleedMm: 2,
          qrSlot: { x: 0.5, y: 0.5, width: 0.4, height: 0.4, paddingPct: 5, cornerRadiusMm: 0 },
        },
        sheet: {
          sheetWidthMm: 210,
          sheetHeightMm: 297,
          marginTopMm: 5,
          marginRightMm: 5,
          marginBottomMm: 5,
          marginLeftMm: 5,
          gapXMm: 3,
          gapYMm: 3,
          allowRotate90: false,
        },
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiSuccess<LayoutCalculationResult>;
    assert.equal(body.data.rotated, false);
    assert.equal(body.data.cardsPerSheet, 8);
    assert.equal(body.data.slots[0].trimBox.widthMm, 85.6);
    assert.equal(body.data.slots[0].trimBox.heightMm, 54);
  });

  it('POST /api/v1/layouts/calculate returns 422 when card does not fit and 404 for missing IDs', async () => {
    const tooBig = await fetch(`${baseUrl}/api/v1/layouts/calculate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        card: {
          cardWidthMm: 250,
          cardHeightMm: 250,
          bleedMm: 2,
          qrSlot: { x: 0.2, y: 0.2, width: 0.5, height: 0.5, paddingPct: 5, cornerRadiusMm: 0 },
        },
        sheetId: 'preset-a4',
      }),
    });
    assert.equal(tooBig.status, 422);
    const tooBigBody = (await tooBig.json()) as ApiError;
    assert.equal(tooBigBody.error.code, 'CARD_DOES_NOT_FIT');

    const missingTpl = await fetch(`${baseUrl}/api/v1/layouts/calculate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ templateId: 'missing', sheetId: 'preset-a4' }),
    });
    assert.equal(missingTpl.status, 404);
  });
});
