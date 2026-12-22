import { Router, type Response } from 'express';
import type { ApiSuccess } from '../../shared/types.js';
import { config } from '../config.js';
import { QrBatchRepository } from '../repositories/qrBatch.repository.js';
import { SheetRepository } from '../repositories/sheet.repository.js';
import { TemplateRepository } from '../repositories/template.repository.js';
import { ExportService } from '../services/export.service.js';
import { LayoutService } from '../services/layout.service.js';
import { QrBatchService } from '../services/qrBatch.service.js';
import { SheetService } from '../services/sheet.service.js';
import { TemplateService } from '../services/template.service.js';
import { createExportRouter } from './export.routes.js';
import { healthRouter } from './health.routes.js';
import { createLayoutRouter } from './layout.routes.js';
import { createQrBatchRouter } from './qrBatch.routes.js';
import { createSheetRouter } from './sheet.routes.js';
import { createTemplateRouter } from './template.routes.js';

export function createApiRouter(dataDir: string): Router {
  const apiRouter = Router();

  const templateRepo = new TemplateRepository(dataDir);
  const templateService = new TemplateService(templateRepo);
  const sheetRepo = new SheetRepository(dataDir);
  const sheetService = new SheetService(sheetRepo);
  const layoutService = new LayoutService(templateService, sheetService);
  const qrBatchRepo = new QrBatchRepository(dataDir);
  const qrBatchService = new QrBatchService(qrBatchRepo);
  const exportService = new ExportService(templateService, sheetService, qrBatchService);

  // Mounted under /api/v1
  apiRouter.get('/', (_req, res: Response<ApiSuccess<Record<string, unknown>>>) => {
    res.status(200).json({
      success: true,
      data: {
        service: config.serviceName,
        version: config.version,
        apiVersion: config.apiVersion,
        endpoints: {
          health: 'GET /api/v1/health',
          templates: '/api/v1/templates',
          sheets: '/api/v1/sheets',
          layouts: 'POST /api/v1/layouts/calculate',
          qrBatches: '/api/v1/qr-batches',
          exportPdf: 'POST /api/v1/exports/pdf',
          exportManifest: 'POST /api/v1/exports/manifest',
        },
      },
    });
  });

  apiRouter.use('/health', healthRouter);
  apiRouter.use('/templates', createTemplateRouter(templateService));
  apiRouter.use('/sheets', createSheetRouter(sheetService));
  apiRouter.use('/layouts', createLayoutRouter(layoutService));
  apiRouter.use('/qr-batches', createQrBatchRouter(qrBatchService));
  apiRouter.use('/exports', createExportRouter(exportService));

  return apiRouter;
}
