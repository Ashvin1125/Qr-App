import { Router, type Request, type Response } from 'express';
import type { ApiSuccess, SheetConfig } from '../../shared/types.js';
import { createSheetSchema, updateSheetSchema } from '../schemas/sheet.schema.js';
import type { SheetService } from '../services/sheet.service.js';

export function createSheetRouter(service: SheetService): Router {
  const router = Router();

  router.get('/', async (_req, res: Response<ApiSuccess<SheetConfig[]>>) => {
    const sheets = await service.list();
    res.status(200).json({
      success: true,
      data: sheets,
      meta: { count: sheets.length },
    });
  });

  router.get('/:id', async (req: Request<{ id: string }>, res: Response<ApiSuccess<SheetConfig>>) => {
    const sheet = await service.getById(req.params.id);
    res.status(200).json({ success: true, data: sheet });
  });

  router.post('/', async (req, res: Response<ApiSuccess<SheetConfig>>) => {
    const input = createSheetSchema.parse(req.body);
    const created = await service.create(input);
    res.status(201).location(`/api/v1/sheets/${created.id}`).json({
      success: true,
      data: created,
    });
  });

  router.patch('/:id', async (req: Request<{ id: string }>, res: Response<ApiSuccess<SheetConfig>>) => {
    const input = updateSheetSchema.parse(req.body);
    const updated = await service.update(req.params.id, input);
    res.status(200).json({ success: true, data: updated });
  });

  router.delete(
    '/:id',
    async (req: Request<{ id: string }>, res: Response<ApiSuccess<{ deleted: true; id: string }>>) => {
      const result = await service.remove(req.params.id);
      res.status(200).json({ success: true, data: result });
    },
  );

  return router;
}
