import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/app.js';
import { extractTepexiaId, parseRawQrText } from '../server/engine/qrBatch.js';
import type { ApiError, ApiSuccess, QrBatch } from '../shared/types.js';

const SAMPLE_PNG =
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

describe('QR Batch pure helpers', () => {
  it('extracts Tepexia short IDs from URLs', () => {
    assert.equal(extractTepexiaId('https://tepexia.com/r/ab12cd'), 'AB12CD');
    assert.equal(extractTepexiaId('https://www.tepexia.com/r/XY99Z1/?ref=card'), 'XY99Z1');
    assert.equal(extractTepexiaId('https://example.com/other'), undefined);
  });

  it('parses CSV with header row and plain newline URLs', () => {
    const csv = `label,url
"Shop A",https://tepexia.com/r/aa11bb
https://tepexia.com/r/cc22dd/

`;
    const parsed = parseRawQrText(csv);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].label, 'Shop A');
    assert.equal(parsed[1].label, 'CC22DD');
  });
});

describe('QR Batches REST API (/api/v1/qr-batches)', () => {
  let tempDir: string;
  let server: Server;
  let baseUrl: string;
  let batchId = '';

  before(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), 'sheetflow-batches-'));
    const started = await startServer(tempDir);
    server = started.server;
    baseUrl = started.baseUrl;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await rm(tempDir, { recursive: true, force: true });
  });

  it('rejects empty batch and unsafe URLs', async () => {
    const emptyRes = await fetch(`${baseUrl}/api/v1/qr-batches`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Empty Batch' }),
    });
    assert.equal(emptyRes.status, 400);

    const badUrl = await fetch(`${baseUrl}/api/v1/qr-batches`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Unsafe',
        items: [{ sourceType: 'url', sourceValue: 'javascript:alert(1)' }],
      }),
    });
    assert.equal(badUrl.status, 400);
  });

  it('POST creates batch, extracts Tepexia IDs, and detects duplicates', async () => {
    const res = await fetch(`${baseUrl}/api/v1/qr-batches`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Dec 21 Print Run',
        rawText: [
          'https://tepexia.com/r/ab12cd',
          'https://tepexia.com/r/ef34gh',
          'https://tepexia.com/r/AB12CD/',
        ].join('\n'),
      }),
    });
    assert.equal(res.status, 201);
    const body = (await res.json()) as ApiSuccess<QrBatch>;
    assert.equal(res.headers.get('location'), `/api/v1/qr-batches/${body.data.id}`);
    assert.equal(body.data.items.length, 3);
    assert.equal(body.data.items[0].label, 'AB12CD');
    assert.equal(body.data.items[1].label, 'EF34GH');
    assert.equal(body.data.duplicateCount, 1);
    assert.deepEqual(body.data.duplicates[0].indices, [0, 2]);
    batchId = body.data.id;
  });

  it('POST /:id/items detects duplicate between image QR decodedText and URL item', async () => {
    const res = await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}/items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        items: [
          {
            sourceType: 'image',
            sourceValue: SAMPLE_PNG,
            decodedText: 'https://tepexia.com/r/ef34gh',
          },
        ],
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiSuccess<QrBatch>;
    assert.equal(body.data.items.length, 4);
    assert.equal(body.data.items[3].label, 'EF34GH');
    assert.equal(body.data.duplicateCount, 2);
  });

  it('supports swap, reorder, rename, and rejects invalid swap/reorder', async () => {
    const badSwap = await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}/swap`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ indexA: 0, indexB: 99 }),
    });
    assert.equal(badSwap.status, 400);

    const beforeGet = (await (
      await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}`)
    ).json()) as ApiSuccess<QrBatch>;
    const firstId = beforeGet.data.items[0].id;
    const secondId = beforeGet.data.items[1].id;

    const swapRes = await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}/swap`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ indexA: 0, indexB: 1 }),
    });
    assert.equal(swapRes.status, 200);
    const swapped = (await swapRes.json()) as ApiSuccess<QrBatch>;
    assert.equal(swapped.data.items[0].id, secondId);
    assert.equal(swapped.data.items[1].id, firstId);

    // Reject non-permutation reorder
    const badOrder = await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}/order`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ orderedItemIds: [firstId] }),
    });
    assert.equal(badOrder.status, 400);

    // Reverse order
    const reversedIds = swapped.data.items.map((i) => i.id).reverse();
    const okOrder = await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}/order`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ orderedItemIds: reversedIds }),
    });
    assert.equal(okOrder.status, 200);
    const reordered = (await okOrder.json()) as ApiSuccess<QrBatch>;
    assert.deepEqual(
      reordered.data.items.map((i) => i.id),
      reversedIds,
    );

    const renameRes = await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Dec 21 Verified Run' }),
    });
    assert.equal(renameRes.status, 200);
    const renamed = (await renameRes.json()) as ApiSuccess<QrBatch>;
    assert.equal(renamed.data.name, 'Dec 21 Verified Run');
  });

  it('DELETE /:id/items/:itemId recomputes duplicates and DELETE /:id deletes batch', async () => {
    const current = (await (
      await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}`)
    ).json()) as ApiSuccess<QrBatch>;
    const dupItemId = current.data.duplicates[0].itemIds[1];

    const delItemRes = await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}/items/${dupItemId}`, {
      method: 'DELETE',
    });
    assert.equal(delItemRes.status, 200);
    const afterItemDel = (await delItemRes.json()) as ApiSuccess<QrBatch>;
    assert.equal(afterItemDel.data.items.length, 3);
    assert.equal(afterItemDel.data.duplicateCount, 1);

    const delBatchRes = await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}`, {
      method: 'DELETE',
    });
    assert.equal(delBatchRes.status, 200);

    const getMissing = await fetch(`${baseUrl}/api/v1/qr-batches/${batchId}`);
    assert.equal(getMissing.status, 404);
    const errBody = (await getMissing.json()) as ApiError;
    assert.equal(errBody.error.code, 'QR_BATCH_NOT_FOUND');
  });
});
