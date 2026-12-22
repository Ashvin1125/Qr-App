import { Router, type Request, type Response } from 'express';
import type { ApiSuccess, QrBatch } from '../../shared/types.js';
import {
  addQrItemsSchema,
  createQrBatchSchema,
  reorderQrItemsSchema,
  swapQrItemsSchema,
  updateQrBatchSchema,
} from '../schemas/qrBatch.schema.js';
import type { QrBatchService } from '../services/qrBatch.service.js';

export function createQrBatchRouter(service: QrBatchService): Router {
  const router = Router();

  router.get('/', async (_req, res: Response<ApiSuccess<QrBatch[]>>) => {
    const batches = await service.list();
    res.status(200).json({
      success: true,
      data: batches,
      meta: { count: batches.length },
    });
  });

  router.get('/:id', async (req: Request<{ id: string }>, res: Response<ApiSuccess<QrBatch>>) => {
    const batch = await service.getById(req.params.id);
    res.status(200).json({ success: true, data: batch });
  });

  router.post('/', async (req, res: Response<ApiSuccess<QrBatch>>) => {
    const input = createQrBatchSchema.parse(req.body);
    const created = await service.create(input);
    res.status(201).location(`/api/v1/qr-batches/${created.id}`).json({
      success: true,
      data: created,
    });
  });

  router.patch('/:id', async (req: Request<{ id: string }>, res: Response<ApiSuccess<QrBatch>>) => {
    const input = updateQrBatchSchema.parse(req.body);
    const updated = await service.rename(req.params.id, input);
    res.status(200).json({ success: true, data: updated });
  });

  router.post(
    '/:id/items',
    async (req: Request<{ id: string }>, res: Response<ApiSuccess<QrBatch>>) => {
      const input = addQrItemsSchema.parse(req.body);
      const updated = await service.addItems(req.params.id, input);
      res.status(200).json({ success: true, data: updated });
    },
  );

  router.post(
    '/:id/swap',
    async (req: Request<{ id: string }>, res: Response<ApiSuccess<QrBatch>>) => {
      const input = swapQrItemsSchema.parse(req.body);
      const updated = await service.swapItems(req.params.id, input);
      res.status(200).json({ success: true, data: updated });
    },
  );

  router.put(
    '/:id/order',
    async (req: Request<{ id: string }>, res: Response<ApiSuccess<QrBatch>>) => {
      const input = reorderQrItemsSchema.parse(req.body);
      const updated = await service.reorderItems(req.params.id, input);
      res.status(200).json({ success: true, data: updated });
    },
  );

  router.delete(
    '/:id/items/:itemId',
    async (
      req: Request<{ id: string; itemId: string }>,
      res: Response<ApiSuccess<QrBatch>>,
    ) => {
      const updated = await service.removeItem(req.params.id, req.params.itemId);
      res.status(200).json({ success: true, data: updated });
    },
  );

  router.delete(
    '/:id',
    async (req: Request<{ id: string }>, res: Response<ApiSuccess<{ deleted: true; id: string }>>) => {
      const result = await service.remove(req.params.id);
      res.status(200).json({ success: true, data: result });
    },
  );

  return router;
}
