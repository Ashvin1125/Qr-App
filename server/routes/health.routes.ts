import { Router, type Response } from 'express';
import type { ApiSuccess, HealthStatus } from '../../shared/types.js';
import { config } from '../config.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res: Response<ApiSuccess<HealthStatus>>) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      service: config.serviceName,
      version: config.version,
      apiVersion: config.apiVersion,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    },
  });
});
