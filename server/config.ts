import path from 'node:path';

export const config = {
  serviceName: 'tepexia-sheetflow-api',
  version: '0.1.0',
  apiVersion: 'v1',
  apiPrefix: '/api/v1',
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '127.0.0.1',
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  dataDir: process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data'),
} as const;
