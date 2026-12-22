import { Router, type Response } from 'express';
import type { ApiSuccess, LayoutCalculationResult } from '../../shared/types.js';
import { calculateLayoutSchema } from '../schemas/sheet.schema.js';
import type { LayoutService } from '../services/layout.service.js';

export function createLayoutRouter(service: LayoutService): Router {
  const router = Router();

  router.post('/calculate', async (req, res: Response<ApiSuccess<LayoutCalculationResult>>) => {
    const input = calculateLayoutSchema.parse(req.body);
    const result = await service.calculate(input);
    res.status(200).json({ success: true, data: result });
  });

  return router;
}
