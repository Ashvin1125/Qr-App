import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/app.js';
import type { ApiError, ApiSuccess, CardTemplate } from '../shared/types.js';

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const validTemplatePayload = {
  name: 'Tepexia 3-in-1 Connect Card',
  imageDataUrl: SAMPLE_PNG_DATA_URL,
  cardWidthMm: 85.6,
  cardHeightMm: 54,
  cornerRadiusMm: 4,
  bleedMm: 2,
  qrSlot: {
    x: 0.52,
    y: 0.48,
    width: 0.4,
    height: 0.42,
    paddingPct: 6,
    cornerRadiusMm: 2,
  },
};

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

async function stopServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

describe('Card Templates REST API (/api/v1/templates)', () => {
  let tempDir: string;
  let server: Server;
  let baseUrl: string;
  let createdId = '';

  before(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), 'sheetflow-templates-'));
    const started = await startServer(tempDir);
    server = started.server;
    baseUrl = started.baseUrl;
  });

  after(async () => {
    await stopServer(server);
    await rm(tempDir, { recursive: true, force: true });
  });

  it('GET /api/v1/templates initially returns empty array with meta.count = 0', async () => {
    const res = await fetch(`${baseUrl}/api/v1/templates`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiSuccess<CardTemplate[]>;
    assert.equal(body.success, true);
    assert.deepEqual(body.data, []);
    assert.equal(body.meta?.count, 0);
  });

  it('POST /api/v1/templates validates and rejects invalid payloads', async () => {
    // Out-of-bounds QR slot
    const badBounds = await fetch(`${baseUrl}/api/v1/templates`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...validTemplatePayload,
        qrSlot: { ...validTemplatePayload.qrSlot, x: 0.8, width: 0.4 },
      }),
    });
    assert.equal(badBounds.status, 400);
    const boundsBody = (await badBounds.json()) as ApiError;
    assert.equal(boundsBody.error.code, 'VALIDATION_ERROR');

    // Invalid imageDataUrl
    const badImage = await fetch(`${baseUrl}/api/v1/templates`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...validTemplatePayload,
        imageDataUrl: 'javascript:alert(1)',
      }),
    });
    assert.equal(badImage.status, 400);
    const imageBody = (await badImage.json()) as ApiError;
    assert.equal(imageBody.error.code, 'VALIDATION_ERROR');
  });

  it('POST /api/v1/templates creates a template and sets Location header', async () => {
    const res = await fetch(`${baseUrl}/api/v1/templates`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validTemplatePayload),
    });
    assert.equal(res.status, 201);

    const body = (await res.json()) as ApiSuccess<CardTemplate>;
    assert.equal(body.success, true);
    assert.equal(body.data.name, validTemplatePayload.name);
    assert.equal(body.data.cardWidthMm, 85.6);
    assert.ok(body.data.id.length > 10);
    assert.ok(!Number.isNaN(Date.parse(body.data.createdAt)));
    assert.equal(res.headers.get('location'), `/api/v1/templates/${body.data.id}`);
    createdId = body.data.id;
  });

  it('GET /api/v1/templates/:id returns the created template', async () => {
    const res = await fetch(`${baseUrl}/api/v1/templates/${createdId}`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiSuccess<CardTemplate>;
    assert.equal(body.data.id, createdId);
    assert.deepEqual(body.data.qrSlot, validTemplatePayload.qrSlot);
  });

  it('PATCH /api/v1/templates/:id updates partial fields and validates merged QR bounds', async () => {
    // Reject empty body
    const emptyRes = await fetch(`${baseUrl}/api/v1/templates/${createdId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(emptyRes.status, 400);

    // Reject merged QR slot exceeding card right edge (existing x=0.52 + new width=0.6 = 1.12)
    const badPatch = await fetch(`${baseUrl}/api/v1/templates/${createdId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ qrSlot: { width: 0.6 } }),
    });
    assert.equal(badPatch.status, 400);

    // Valid partial update
    const okPatch = await fetch(`${baseUrl}/api/v1/templates/${createdId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Tepexia 3-in-1 PVC Card',
        qrSlot: { paddingPct: 10 },
      }),
    });
    assert.equal(okPatch.status, 200);
    const body = (await okPatch.json()) as ApiSuccess<CardTemplate>;
    assert.equal(body.data.name, 'Tepexia 3-in-1 PVC Card');
    assert.equal(body.data.qrSlot.paddingPct, 10);
    assert.equal(body.data.qrSlot.x, 0.52);
  });

  it('persists templates across server restarts using JSON file storage', async () => {
    await stopServer(server);
    const restarted = await startServer(tempDir);
    server = restarted.server;
    baseUrl = restarted.baseUrl;

    const res = await fetch(`${baseUrl}/api/v1/templates`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiSuccess<CardTemplate[]>;
    assert.equal(body.meta?.count, 1);
    assert.equal(body.data[0].id, createdId);
    assert.equal(body.data[0].name, 'Tepexia 3-in-1 PVC Card');
  });

  it('DELETE /api/v1/templates/:id removes template and returns 404 thereafter', async () => {
    const delRes = await fetch(`${baseUrl}/api/v1/templates/${createdId}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
    const delBody = (await delRes.json()) as ApiSuccess<{ deleted: true; id: string }>;
    assert.equal(delBody.data.deleted, true);
    assert.equal(delBody.data.id, createdId);

    const getRes = await fetch(`${baseUrl}/api/v1/templates/${createdId}`);
    assert.equal(getRes.status, 404);
    const getBody = (await getRes.json()) as ApiError;
    assert.equal(getBody.error.code, 'TEMPLATE_NOT_FOUND');

    const patchMissing = await fetch(`${baseUrl}/api/v1/templates/nonexistent`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Ghost' }),
    });
    assert.equal(patchMissing.status, 404);

    const delMissing = await fetch(`${baseUrl}/api/v1/templates/nonexistent`, {
      method: 'DELETE',
    });
    assert.equal(delMissing.status, 404);
  });
});
