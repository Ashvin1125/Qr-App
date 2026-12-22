import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { createApp } from '../server/app.js';
import { mmToPt } from '../server/engine/units.js';
import type { ApiError, ApiSuccess, CardTemplate, QrBatch } from '../shared/types.js';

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

describe('Exports REST API (/api/v1/exports)', () => {
  let tempDir: string;
  let server: Server;
  let baseUrl: string;
  let templateId = '';
  let batchId = '';

  before(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), 'sheetflow-exports-'));
    const started = await startServer(tempDir);
    server = started.server;
    baseUrl = started.baseUrl;

    const tplRes = await fetch(`${baseUrl}/api/v1/templates`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Tepexia 3-in-1 Card',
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
    templateId = ((await tplRes.json()) as ApiSuccess<CardTemplate>).data.id;

    // 10 URL QRs + 1 PNG image QR = 11 cards (spans 2 A4 sheets at 9 rotated cards/sheet)
    const urls = Array.from({ length: 10 }, (_, i) => ({
      sourceType: 'url' as const,
      sourceValue: `https://tepexia.com/r/TPX${String(i + 1).padStart(3, '0')}`,
    }));
    const batchRes = await fetch(`${baseUrl}/api/v1/qr-batches`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Launch Batch',
        items: [
          ...urls,
          {
            sourceType: 'image',
            sourceValue: SAMPLE_PNG_DATA_URL,
            label: 'IMG011',
            decodedText: 'https://tepexia.com/r/IMG011',
          },
        ],
      }),
    });
    batchId = ((await batchRes.json()) as ApiSuccess<QrBatch>).data.id;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await rm(tempDir, { recursive: true, force: true });
  });

  it('POST /api/v1/exports/pdf generates a valid multi-sheet print PDF with exact A4 mm dimensions', async () => {
    const res = await fetch(`${baseUrl}/api/v1/exports/pdf`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        templateId,
        sheetId: 'preset-a4',
        batchId,
        showCropMarks: true,
        showDieCutOutline: true,
        showIdLabels: true,
        showSheetFooter: true,
        filename: 'tepexia-launch-print',
      }),
    });

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    assert.match(res.headers.get('content-disposition') ?? '', /tepexia-launch-print\.pdf/);
    assert.equal(res.headers.get('x-sheetflow-pages'), '2');
    assert.equal(res.headers.get('x-sheetflow-cards'), '11');
    assert.equal(res.headers.get('x-sheetflow-duplicates'), '0');

    const bytes = new Uint8Array(await res.arrayBuffer());
    const header = Buffer.from(bytes.slice(0, 5)).toString('ascii');
    assert.equal(header, '%PDF-');

    const loaded = await PDFDocument.load(bytes);
    assert.equal(loaded.getPageCount(), 2);

    const firstPage = loaded.getPage(0);
    assert.ok(Math.abs(firstPage.getWidth() - mmToPt(210)) < 0.2);
    assert.ok(Math.abs(firstPage.getHeight() - mmToPt(297)) < 0.2);
  });

  it('POST /api/v1/exports/manifest generates CSV pairing manifest across sheets', async () => {
    const res = await fetch(`${baseUrl}/api/v1/exports/manifest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        templateId,
        sheetId: 'preset-a4',
        batchId,
      }),
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/csv/);
    assert.equal(res.headers.get('x-sheetflow-pages'), '2');

    const csv = await res.text();
    const lines = csv.trim().split('\n');
    assert.equal(lines.length, 12); // header + 11 cards
    assert.match(lines[0], /^Sheet,Row,Col,SlotIndex,Rotated90,LabelOrID/);
    assert.match(lines[1], /^1,1,1,1,true,TPX001,url,https:\/\/tepexia\.com\/r\/TPX001/);
    assert.match(lines[10], /^2,1,1,10,true,TPX010,url,/);
    assert.match(lines[11], /^2,1,2,11,true,IMG011,image,https:\/\/tepexia\.com\/r\/IMG011/);
  });

  it('returns 404 when template, sheet, or batch does not exist', async () => {
    const res = await fetch(`${baseUrl}/api/v1/exports/pdf`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        templateId: 'missing',
        sheetId: 'preset-a4',
        batchId,
      }),
    });
    assert.equal(res.status, 404);
    const body = (await res.json()) as ApiError;
    assert.equal(body.error.code, 'TEMPLATE_NOT_FOUND');
  });
});
