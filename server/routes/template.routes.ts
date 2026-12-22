import { Router, type Request, type Response } from 'express';
import type { ApiSuccess, CardTemplate } from '../../shared/types.js';
import {
  createTemplateSchema,
  updateTemplateSchema,
} from '../schemas/template.schema.js';
import type { TemplateService } from '../services/template.service.js';

export function createTemplateRouter(service: TemplateService): Router {
  const router = Router();

  router.get('/', async (_req, res: Response<ApiSuccess<CardTemplate[]>>) => {
    const templates = await service.list();
    res.status(200).json({
      success: true,
      data: templates,
      meta: { count: templates.length },
    });
  });

  router.get('/:id', async (req: Request<{ id: string }>, res: Response<ApiSuccess<CardTemplate>>) => {
    const template = await service.getById(req.params.id);
    res.status(200).json({
      success: true,
      data: template,
    });
  });

  router.post('/', async (req, res: Response<ApiSuccess<CardTemplate>>) => {
    const input = createTemplateSchema.parse(req.body);
    const created = await service.create(input);
    res.status(201).location(`/api/v1/templates/${created.id}`).json({
      success: true,
      data: created,
    });
  });

  router.patch('/:id', async (req: Request<{ id: string }>, res: Response<ApiSuccess<CardTemplate>>) => {
    const input = updateTemplateSchema.parse(req.body);
    const updated = await service.update(req.params.id, input);
    res.status(200).json({
      success: true,
      data: updated,
    });
  });

  router.delete(
    '/:id',
    async (req: Request<{ id: string }>, res: Response<ApiSuccess<{ deleted: true; id: string }>>) => {
      const result = await service.remove(req.params.id);
      res.status(200).json({
        success: true,
        data: result,
      });
    },
  );

  return router;
}
