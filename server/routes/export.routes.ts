import { Router, type Response } from 'express';
import { exportManifestSchema, exportPdfSchema } from '../schemas/export.schema.js';
import type { ExportService } from '../services/export.service.js';

export function createExportRouter(service: ExportService): Router {
  const router = Router();

  router.post('/pdf', async (req, res: Response) => {
    const input = exportPdfSchema.parse(req.body);
    const result = await service.exportPdf(input);

    res
      .status(200)
      .setHeader('Content-Type', 'application/pdf')
      .setHeader('Content-Disposition', `attachment; filename="${result.filename}"`)
      .setHeader('X-SheetFlow-Pages', String(result.pages))
      .setHeader('X-SheetFlow-Cards', String(result.cards))
      .setHeader('X-SheetFlow-Duplicates', String(result.duplicates))
      .send(Buffer.from(result.bytes));
  });

  router.post('/manifest', async (req, res: Response) => {
    const input = exportManifestSchema.parse(req.body);
    const result = await service.exportManifest(input);

    res
      .status(200)
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader('Content-Disposition', `attachment; filename="${result.filename}"`)
      .setHeader('X-SheetFlow-Pages', String(result.pages))
      .setHeader('X-SheetFlow-Cards', String(result.cards))
      .setHeader('X-SheetFlow-Duplicates', String(result.duplicates))
      .send(result.csv);
  });

  return router;
}
