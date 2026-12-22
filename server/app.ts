import cors from 'cors';
import express, { type Express } from 'express';
import { config } from './config.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFound.js';
import { createApiRouter } from './routes/index.js';

export interface AppOptions {
  dataDir?: string;
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  const dataDir = options.dataDir ?? config.dataDir;

  app.disable('x-powered-by');
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '15mb' }));

  app.use(config.apiPrefix, createApiRouter(dataDir));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
