import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/app.js';
import type { ApiError, ApiSuccess, HealthStatus } from '../shared/types.js';

describe('REST API Foundation (/api/v1)', () => {
  let server: Server;
  let baseUrl: string;

  before(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        assert(addr && typeof addr !== 'string');
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('GET /api/v1 returns 200 with endpoint directory', async () => {
    const res = await fetch(`${baseUrl}/api/v1`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiSuccess<{
      service: string;
      endpoints: Record<string, string>;
    }>;
    assert.equal(body.success, true);
    assert.equal(body.data.service, 'tepexia-sheetflow-api');
    assert.equal(body.data.endpoints.health, 'GET /api/v1/health');
    assert.equal(body.data.endpoints.templates, '/api/v1/templates');
  });

  it('GET /api/v1/health returns 200 with standard success envelope', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/);

    const body = (await res.json()) as ApiSuccess<HealthStatus>;
    assert.equal(body.success, true);
    assert.equal(body.data.status, 'ok');
    assert.equal(body.data.service, 'tepexia-sheetflow-api');
    assert.equal(body.data.apiVersion, 'v1');
    assert.equal(typeof body.data.uptimeSeconds, 'number');
    assert.ok(!Number.isNaN(Date.parse(body.data.timestamp)));
  });

  it('hides x-powered-by header and sets CORS header', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
  });

  it('returns 404 JSON error envelope for unknown routes', async () => {
    const res = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    assert.equal(res.status, 404);

    const body = (await res.json()) as ApiError;
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'NOT_FOUND');
    assert.match(body.error.message, /GET \/api\/v1\/does-not-exist/);
  });

  it('returns 400 JSON error envelope for malformed JSON bodies', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(res.status, 400);

    const body = (await res.json()) as ApiError;
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'INVALID_JSON');
  });
});
